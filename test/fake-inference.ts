import { MODEL } from '../src/config.js';

export const REVIEW_MODEL = 'zai-org/GLM-5.4';
export const REVIEW_SUMMARY = 'The fixture adds a lab setup check and covers the changed path.';
export const catalog = [REVIEW_MODEL, MODEL].map(id => ({ id, created: 0, context_length: 32_768, max_output_tokens: 4_096 }));
export function sse(delta: unknown, finish = 'stop', usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number }) {
  const chunk = (d: unknown, f: string | null) => `data: ${JSON.stringify({ id: 'test', object: 'chat.completion.chunk', created: 1,
    choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`;
  return new Response(chunk(delta, null) + chunk({}, finish) + (usage ? `data: ${JSON.stringify({ choices: [], usage })}\n\n` : '') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
}

export function reply(findings: unknown[] = [], summary = REVIEW_SUMMARY) {
  return sse({ role: 'assistant', content: JSON.stringify({ version: 1, findings, summary, coverage: { complete: true, notes: [] } }) });
}
