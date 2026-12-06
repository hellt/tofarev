import assert from 'node:assert/strict';
import { ENDPOINT, MODEL } from '../src/config.js';
import { catalog, reply, REVIEW_MODEL, sse } from './fake-inference.js';

// Node preloads this fixture only for the parent CLI process in container tests.
globalThis.fetch = async (target, init) => {
  const url = new URL(String(target));
  assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer container-test-key');
  if (url.href === `${ENDPOINT}/models` || url.href === `${ENDPOINT}/models?verbose=true`) {
    return Response.json({ data: catalog.map(model => ({ ...model, supported_features: ['tools', 'reasoning'] })) });
  }
  assert.equal(url.href, `${ENDPOINT}/chat/completions`);
  const body = JSON.parse(String(init?.body));
  assert.equal(body.model, process.argv[2] === 'review' ? REVIEW_MODEL : MODEL);
  assert.doesNotMatch(JSON.stringify(body), /container-test-key/);
  if (process.argv[2] === 'digest') {
    return sse({ role: 'assistant', content: '# Digest\n\n## Core\n\n### Talk number 1: lossless fabric study\n\n- Fabric congestion.\n\n## Themes\n\n- Datacenter fabrics.\n' });
  }
  const tool = body.messages.find((message: { role: string }) => message.role === 'tool');
  if (tool) {
    if (process.env.TOFAREV_TEST_TOOL !== 'deny') assert.match(JSON.stringify(tool.content), /evaluation-only/);
    return reply();
  }
  const file = process.env.TOFAREV_TEST_TOOL === 'deny' ? '/etc/passwd' : 'standards.json';
  return sse({ role: 'assistant', tool_calls: [{ index: 0, id: 'read_1', type: 'function',
    function: { name: 'read', arguments: JSON.stringify({ path: file }) } }] }, 'tool_calls');
};
