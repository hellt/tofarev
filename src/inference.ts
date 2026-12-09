import { createServer } from 'node:http';
import { once } from 'node:events';
import { type Config, ENDPOINT, MODEL } from './config.js';
import { contract } from './review-policy.js';

// A busy provider (408, 429, 5xx or a dropped connection) is retried for this window before one model call fails.
export const RETRY = { windowMs: 10 * 60_000, baseDelayMs: 1_000, maxDelayMs: 60_000, maxRetryAfterMs: 120_000 } as const;
export type RetryPolicy = { windowMs: number; baseDelayMs: number; maxDelayMs: number; maxRetryAfterMs: number };

// Delay before the next attempt, or null when the retry window would be exceeded.
export function retryDelay(attempt: number, retryAfter: string | null, r: RetryPolicy, elapsedMs: number, now = Date.now()): number | null {
  const backoff = Math.min(r.baseDelayMs * 2 ** attempt, r.maxDelayMs);
  const seconds = retryAfter?.trim() === '' ? NaN : Number(retryAfter);
  const hint = Number.isFinite(seconds) ? seconds * 1000 : (Date.parse(retryAfter ?? '') || NaN) - now;
  const delay = Math.min(Math.max(backoff, Number.isFinite(hint) ? hint : 0), r.maxRetryAfterMs);
  return elapsedMs + delay > r.windowMs ? null : Math.max(0, delay);
}
const pause = (ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
  if (signal.aborted) return resolve();
  const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
  const timer = setTimeout(done, ms);
  signal.addEventListener('abort', done, { once: true });
});

// The worker receives a placeholder credential for the loopback endpoint.
export async function inferenceProxy(c: Config, key: string, transport: typeof fetch = fetch,
  finalize: (reason: 'deadline' | 'call allowance') => string = reason => `The review ${reason} is nearly exhausted. Finalize now with the Markdown review followed by JSON, using supported findings already investigated. Do not call tools. Set coverage.complete=false and describe unfinished scope in coverage.notes.\n${contract}`,
  model: string = MODEL, review?: { outputTokens?: number }, retry: RetryPolicy = RETRY) {
  let turns = 0, finalized = false; let failure: string | null = null; const controller = new AbortController();
  const started = Date.now();
  const deadline = review ? undefined : setTimeout(() => { failure = 'Inference deadline reached.'; controller.abort(); }, c.limits.durationMs);
  const server = createServer(async (req, res) => {
    const disconnected = new AbortController();
    res.once('close', () => disconnected.abort());
    const signal = AbortSignal.any([controller.signal, disconnected.signal]);
    const reject = (status: number, message: string, recoverable = false) => {
      if (!recoverable) failure = message;
      if (res.destroyed) return;
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message } }));
    };
    if (req.url !== '/v1/chat/completions' || req.method !== 'POST') return reject(400, 'Unsupported inference request.');
    const chunks: Buffer[] = []; let bytes = 0;
    try {
      for await (const chunk of req) {
        bytes += chunk.length; chunks.push(chunk);
        if (!review && bytes > c.limits.requestBytes) return reject(400, 'Inference request byte limit exceeded.');
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (body.model !== model || !Array.isArray(body.messages)) return reject(400, 'Unexpected inference model or input.');
      turns++;
      if (!review && c.limits.turns !== undefined && turns > c.limits.turns) return reject(400, 'Model turn budget exceeded.');
      const deadlineNear = !review && Date.now() - started >= c.limits.durationMs - Math.min(180_000, c.limits.durationMs / 3);
      if (!review && (deadlineNear || (c.limits.turns !== undefined && turns >= Math.max(1, c.limits.turns - 2)))) {
        finalized = true;
        delete body.tools; delete body.tool_choice;
        body.messages.push({ role: 'system', content: finalize(deadlineNear ? 'deadline' : 'call allowance') });
      }
      const maxTokens = review ? review.outputTokens : c.limits.outputTokens;
      if (maxTokens) body.max_tokens = Math.min(Number(body.max_tokens) || maxTokens, maxTokens);
      else delete body.max_tokens;
      body.reasoning_effort = c.reasoningEffort;
      delete body.max_completion_tokens;
      const call = turns, callStarted = Date.now();
      console.error(`Token Factory call ${call} started (effort=${c.reasoningEffort}, request=${bytes} bytes).`);
      const retryStarted = Date.now();
      for (let attempt = 0; ; attempt++) {
        const wait = (retryAfter: string | null) => signal.aborted ? null : retryDelay(attempt, retryAfter, retry, Date.now() - retryStarted);
        const waitThen = async (delay: number | null) => { if (delay === null) return false; await pause(delay, signal); return true; };
        let response: Response;
        try { response = await transport(`${ENDPOINT}/chat/completions`, { method: 'POST', redirect: 'error', signal,
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
        catch {
          const delay = wait(null);
          console.error(`Token Factory call ${call} attempt ${attempt + 1} received no response${delay === null ? '' : `; retrying in ${Math.ceil(delay / 1000)}s`}.`);
          if (!await waitThen(delay)) return reject(400, 'Token Factory request failed.');
          continue;
        }
        if (!response.ok) {
          const busy = response.status === 408 || response.status === 429 || response.status >= 500;
          const delay = busy ? wait(response.headers.get('retry-after')) : null;
          if (delay !== null) {
            await response.body?.cancel();
            console.error(`Token Factory call ${call} attempt ${attempt + 1} received HTTP ${response.status}; retrying in ${Math.ceil(delay / 1000)}s.`);
            await waitThen(delay); continue;
          }
          console.error(`Token Factory call ${call} attempt ${attempt + 1} received HTTP ${response.status}; ${busy ? 'retry window exhausted' : 'not retried'}.`);
          if (review && [400, 413, 422].includes(response.status)) {
            const reader = response.body?.getReader();
            const detail = reader && Buffer.from((await reader.read()).value ?? []).subarray(0, 16_384).toString();
            await reader?.cancel();
            if (response.status === 413 || /context.{0,30}(?:length|window|limit)|too many (?:input )?tokens|prompt is too long|context_length_exceeded/i.test(detail ?? '')) {
              return reject(400, 'Maximum context length exceeded.', true);
            }
          } else await response.body?.cancel();
          return reject(400, response.status === 401 || response.status === 403 ? 'Token Factory authentication failed.' : 'Token Factory model request failed.');
        }
        console.error(`Token Factory call ${call} response headers received in ${Math.round((Date.now() - callStarted) / 1000)}s.`);
        res.writeHead(200, { 'Content-Type': response.headers.get('content-type') || 'application/json' });
        let tail = '', received = false;
        if (response.body) for await (const chunk of response.body) {
          if (!received) { received = true; console.error(`Token Factory call ${call} first data received in ${Math.round((Date.now() - callStarted) / 1000)}s.`); }
          if (!res.write(chunk)) await once(res, 'drain', { signal });
          // [DONE] completes an OpenAI stream even if its HTTP socket stays open.
          if (body.stream) {
            tail += Buffer.from(chunk).toString('utf8');
            if (/(?:^|\n)data: *\[DONE\]\r?\n/.test(tail)) break;
            tail = tail.slice(-128);
          }
        }
        res.end(); console.error(`Token Factory call ${call} completed in ${Math.round((Date.now() - callStarted) / 1000)}s.`); return;
      }
    } catch { if (!res.headersSent) reject(400, 'Inference stream failed.'); else { failure = 'Inference stream failed.'; res.end(); } }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  return { endpoint: `http://127.0.0.1:${address.port}/v1`, get failure() { return failure; }, get turns() { return turns; }, get finalized() { return finalized; },
    close: async () => { clearTimeout(deadline); controller.abort(); server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); } };
}

