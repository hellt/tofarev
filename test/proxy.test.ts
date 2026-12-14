import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inferenceProxy, RETRY, retryDelay } from '../src/inference.js';
import { parseReviewResult } from '../src/review-policy.js';
import { config, MODEL, apiKey } from '../src/config.js';
import { cases, score } from '../src/evaluation.js';

const input = { model: MODEL, messages: [{ role: 'user', content: 'review' }], max_tokens: 999999 };
const send = (endpoint: string, body: unknown = input) => fetch(`${endpoint}/chat/completions`, { method: 'POST', body: JSON.stringify(body) });
// A fast policy keeps retry tests short; the window is measured in milliseconds here.
const FAST = { windowMs: 40, baseDelayMs: 1, maxDelayMs: 2, maxRetryAfterMs: 4 };
test('proxy requires key and fixed model, caps output, retries transient failures and bounds turns', async () => {
  assert.throws(() => apiKey({}), /TOFAREV_API_KEY/);
  let calls = 0;
  const p = await inferenceProxy(config({ limits: { turns: 1 } }), 'secret', (async (url, init) => {
    assert.equal(url, 'https://api.tokenfactory.nebius.com/v1/chat/completions');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer secret');
    assert.equal(JSON.parse(String(init?.body)).max_tokens, 16_384);
    assert.equal(JSON.parse(String(init?.body)).reasoning_effort, 'high');
    if (++calls === 1) return new Response('retry', { status: 503 });
    return new Response('ok');
  }) as typeof fetch, undefined, undefined, undefined, FAST);
  try {
    assert.equal(await (await send(p.endpoint, { ...input, reasoning_effort: 'max' })).text(), 'ok'); assert.equal(calls, 2);
    assert.equal((await send(p.endpoint)).status, 400); assert.match(p.failure!, /turn budget/);
  } finally { await p.close(); }
});
test('a busy provider is retried with growing waits and then reported', async t => {
  const logged: string[] = [];
  t.mock.method(console, 'error', (line: string) => { logged.push(line); });
  let calls = 0;
  const p = await inferenceProxy(config(), 'key', (async () => {
    calls++;
    return calls % 2 ? new Response('busy', { status: 429, headers: { 'retry-after': '1' } }) : new Response('down', { status: 503 });
  }) as typeof fetch, undefined, undefined, undefined, { ...FAST, maxRetryAfterMs: 4 });
  try {
    const response = await send(p.endpoint);
    assert.equal(response.status, 400); assert.match(await response.text(), /model request failed/);
    assert.ok(calls >= 5, `expected several attempts, got ${calls}`);
    assert.ok(logged.some(l => /attempt 1 received HTTP 429; retrying/.test(l)));
    assert.ok(logged.length && logged.at(-1)!.endsWith('retry window exhausted.'));
    assert.ok(!logged.some(l => /busy|down/.test(l)), 'provider bodies stay out of the log');
  } finally { await p.close(); }
});
test('retry waits grow, honor Retry-After and stop at the window', () => {
  assert.equal(retryDelay(0, null, RETRY, 0), 1_000);
  assert.equal(retryDelay(4, null, RETRY, 0), 16_000);
  assert.equal(retryDelay(5, null, RETRY, 0), 32_000);
  assert.equal(retryDelay(6, null, RETRY, 0), 60_000, 'the wait is capped');
  assert.equal(retryDelay(0, '7', RETRY, 0), 7_000);
  assert.equal(retryDelay(0, '900', RETRY, 0), RETRY.maxRetryAfterMs, 'a long Retry-After is capped');
  const now = Date.parse('2026-12-09T10:00:00Z');
  assert.equal(retryDelay(0, new Date(now + 5000).toUTCString(), RETRY, 0, now), 5_000);
  assert.equal(retryDelay(0, 'soon', RETRY, 0), 1_000, 'an invalid hint is ignored');
  assert.equal(retryDelay(3, null, RETRY, RETRY.windowMs - 8_000), 8_000);
  assert.equal(retryDelay(3, null, RETRY, RETRY.windowMs - 7_999), null, 'the window is never exceeded');
});
test('trusted effort overrides are forwarded on every request', async () => {
  for (const reasoningEffort of ['low', 'max'] as const) {
    const p = await inferenceProxy(config({ reasoningEffort }), 'key', (async (_url, init) => {
      assert.equal(JSON.parse(String(init!.body)).reasoning_effort, reasoningEffort);
      return new Response('ok');
    }) as typeof fetch);
    try { assert.equal((await send(p.endpoint)).status, 200); } finally { await p.close(); }
  }
});
test('authentication, request size and fallback errors are sanitized', async () => {
  for (const [body, transport, message] of [
    [input, async () => new Response('secret provider details', { status: 401 }), 'authentication'],
    [{ ...input, model: 'fallback' }, async () => { throw new Error('should not call'); }, 'Unexpected'],
    [{ ...input, messages: ['x'.repeat(config().limits.requestBytes)] }, async () => { throw new Error('should not call'); }, 'byte limit'],
  ] as const) {
    const p = await inferenceProxy(config(), 'key', transport as typeof fetch);
    try { const response = await send(p.endpoint, body); assert.equal(response.status, 400); const text = await response.text(); assert.match(text, new RegExp(message)); assert.ok(!text.includes('secret')); }
    finally { await p.close(); }
  }
});
test('request bytes are independent of the token window', async () => {
  let calls = 0;
  const p = await inferenceProxy(config(), 'key', (async () => { calls++; return new Response('ok'); }) as typeof fetch);
  try {
    const response = await send(p.endpoint, { ...input, messages: [{ role: 'user', content: 'code '.repeat(40_000) }] });
    assert.equal(response.status, 200); assert.equal(calls, 1); assert.equal(p.failure, null);
  } finally { await p.close(); }
});
test('provider DONE ends the response without waiting for an open HTTP stream', async () => {
  let cancelled = false;
  const p = await inferenceProxy(config(), 'key', (async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('data: {"choices":[]}\n\ndata: [DO')); controller.enqueue(new TextEncoder().encode('NE]\n\n')); },
    cancel() { cancelled = true; },
  }), { headers: { 'content-type': 'text/event-stream' } })) as typeof fetch);
  try {
    const response = await fetch(`${p.endpoint}/chat/completions`, { method: 'POST', body: JSON.stringify({ ...input, stream: true }), signal: AbortSignal.timeout(2000) });
    assert.match(await response.text(), /\[DONE\]/); assert.equal(cancelled, true);
  } finally { await p.close(); }
});
test('PR review has no proxy call cap or application output cap', async () => {
  const p = await inferenceProxy(config({ limits: { turns: 1, outputTokens: 512 } }), 'key', (async (_url, init) => {
    const body = JSON.parse(String(init!.body));
    assert.ok(body.tools);
    assert.equal(body.max_tokens, 50_000);
    return new Response('ok');
  }) as typeof fetch, undefined, MODEL, { outputTokens: 50_000 });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await send(p.endpoint, { ...input, tools: [{ type: 'function' }] })).status, 200);
    assert.equal(p.turns, 5); assert.equal(p.finalized, false); assert.equal(p.failure, null);
  } finally { await p.close(); }
});
test('the final allowance requests JSON without tools instead of discarding investigated findings', async () => {
  const p = await inferenceProxy(config({ limits: { turns: 4 } }), 'key', (async (_url, init) => {
    const body = JSON.parse(String(init!.body));
    if (p.turns === 1) assert.ok(body.tools);
    else { assert.equal(body.tools, undefined); assert.equal(body.tool_choice, undefined); assert.match(body.messages.at(-1).content, /coverage.complete=false/); }
    return new Response('ok');
  }) as typeof fetch);
  try {
    const body = { ...input, tools: [{ type: 'function' }], tool_choice: 'auto' };
    assert.equal((await send(p.endpoint, body)).status, 200); assert.equal(p.finalized, false);
    assert.equal((await send(p.endpoint, body)).status, 200); assert.equal(p.finalized, true);
  } finally { await p.close(); }
});
test('deadline reserve requests schema-valid findings before the hard timeout', async t => {
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  const p = await inferenceProxy(config({ limits: { durationMs: 30_000 } }), 'key', (async (_url, init) => {
    const body = JSON.parse(String(init!.body));
    assert.equal(body.tools, undefined);
    assert.match(body.messages.at(-1).content, /deadline is nearly exhausted/);
    assert.match(body.messages.at(-1).content, /"findings"/);
    return new Response('ok');
  }) as typeof fetch);
  try {
    now += 20_001;
    assert.equal((await send(p.endpoint, { ...input, tools: [{ type: 'function' }] })).status, 200);
    assert.equal(p.finalized, true);
  } finally { await p.close(); }
});
test('hanging digest provider obeys its deadline', async () => {
  const p = await inferenceProxy(config({ limits: { durationMs: 1000 } }), 'key', ((_u, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener('abort', () => reject(new Error('secret abort')));
  })) as typeof fetch);
  try { assert.equal((await send(p.endpoint)).status, 400); assert.ok(p.failure); } finally { await p.close(); }

});
test('evaluation scoring counts duplicate findings as false positives and checks severity/coverage', () => {
  assert.equal(cases.length, 12);
  const c = cases.find(c => c.name === 'duplicate-root-causes')!;
  const f = { priority: 'P2' as const, title: 'Division by zero', location: { revision: 'head' as const, path: 'core/ratio.go', start: 2, end: 2 }, problem: 'panic', impact: 'crash', trigger: 'zero', suggestion: 'guard' };
  const unrelated = { ...f, location: { ...f.location, path: 'core/other.go' } };
  assert.deepEqual(score(c, { version: 1, findings: [f, f, unrelated], coverage: { complete: true, notes: [] } }), {
    name: c.name, expected: 1, matched: 1, missed: 0, falsePositives: 2, duplicates: 1, unsupported: 1,
    correctSeverity: 1, completeCoverage: true,
  });
  assert.equal(score(c, null).missed, 1);
  for (const name of ['shared-ownership-upgrade', 'user-managed-bridge']) {
    const lifecycle = cases.find(entry => entry.name === name)!;
    assert.equal(lifecycle.expected.length, 1);
    assert.equal(score(lifecycle, null).missed, 1);
  }
});

test('review parser repairs transposed closing delimiters', () => {
  const malformed = '{"version":1,"findings":[],"summary":"A summary.","coverage":{"complete":true,"notes":["Coverage note."}]}';
  assert.deepEqual(parseReviewResult(malformed), {
    version: 1, findings: [], summary: 'A summary.', coverage: { complete: true, notes: ['Coverage note.'] },
  });
});

test('review parser accepts one JSON result in a raw or fenced response', () => {
  const result = { version: 1, findings: [], coverage: { complete: true, notes: [] } };
  const block = '\x60\x60\x60json\n' + JSON.stringify(result) + '\n\x60\x60\x60';
  assert.deepEqual(parseReviewResult(block), result);
  assert.deepEqual(parseReviewResult(JSON.stringify(result)), result);
  assert.throws(() => parseReviewResult('# Review\n\nNo findings.\n\n' + block));
  assert.throws(() => parseReviewResult('\x60\x60\x60json\n{}\n\x60\x60\x60\n' + block));
  assert.throws(() => parseReviewResult(block + '\nextra output'));
  assert.throws(() => parseReviewResult('\x60\x60\x60json\n{}\n\x60\x60\x60'));
  assert.throws(() => parseReviewResult(JSON.stringify({ ...result, sessionUrl: 'https://evil.example' })));
});
