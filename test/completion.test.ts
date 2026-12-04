import assert from 'node:assert/strict';
import { test } from 'node:test';
import { complete } from '../extension/completion.js';
import { deployedRegistry } from '../extension/deployment.js';
import { isConversation, isRepository } from '../extension/scope.js';
import { consumerWorkflow } from '../src/consumer.js';
import { parseModelRegistry } from '../src/model-registry.js';

const caller = 'srl-labs/containerlab';
const bot = 'hellt/tofarev';
const first = '1'.repeat(40);
const second = 'b'.repeat(40);
const raw = 'https://raw.githubusercontent.com';
const workflowUrl = `${raw}/${caller}/HEAD/.github/workflows/tofarev.yml`;
const modelUrl = (ref: string) => `${raw}/${bot}/${ref}/models.yaml`;
const yaml = (latest = '5.4') => `models:
  glm:
    latest: zai-org/GLM-${latest}
    glm-5.4: zai-org/GLM-5.4
    glm-5.3-flash: zai-org/GLM-5.3-Flash
    glm-5.5: zai-org/GLM-5.5
`;
const models = [...parseModelRegistry(yaml()).values()];

test('registry follows a changed default-branch pin and caches by full SHA', async () => {
  const requests: string[] = [];
  let ref = first;
  const load = deployedRegistry(caller, bot, async (url, init) => {
    requests.push(String(url));
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.redirect, 'error');
    if (url === workflowUrl) return new Response(consumerWorkflow(bot, ref));
    if (url === modelUrl(first)) return new Response(yaml());
    if (url === modelUrl(second)) return new Response(yaml('5.5'));
    throw new Error('Unexpected public configuration URL');
  });
  assert.deepEqual(await load(), models);
  assert.deepEqual(await load(), models);
  ref = second;
  assert.equal((await load())?.[0]?.id, 'zai-org/GLM-5.5');
  assert.deepEqual(requests, [workflowUrl, modelUrl(first), workflowUrl, workflowUrl, modelUrl(second)]);
});

test('missing configuration, invalid registry, and mismatched pins leave no model suggestions', async () => {
  let workflow = consumerWorkflow(bot, first);
  let registry = yaml();
  let registryRequests = 0;
  const load = deployedRegistry(caller, bot, async url => {
    if (url === workflowUrl) return workflow ? new Response(workflow) : new Response('', { status: 404 });
    registryRequests++;
    return registry ? new Response(registry) : new Response('', { status: 404 });
  });
  assert.deepEqual(await load(), models);
  workflow = consumerWorkflow(bot, second).replace(`bot_ref: ${second}`, `bot_ref: ${first}`);
  assert.equal(await load(), null);
  workflow = consumerWorkflow('stranger/tofarev', first);
  assert.equal(await load(), null);
  workflow = '';
  assert.equal(await load(), null);
  assert.equal(registryRequests, 1);
  workflow = consumerWorkflow(bot, second);
  registry = '';
  assert.equal(await load(), null);
  registry = yaml('99');
  assert.equal(await load(), null);
  registry = yaml('5.5');
  assert.equal((await load())?.[0]?.id, 'zai-org/GLM-5.5');
});

test('only the configured GitHub PR Conversation is in scope', () => {
  assert.ok(isRepository(new URL('https://github.com/srl-labs/containerlab'), caller));
  assert.ok(isRepository(new URL('https://github.com/srl-labs/containerlab/pulls'), caller));
  assert.ok(!isRepository(new URL('https://github.com/srl-labs/containerlab-fork/pull/3660'), caller));
  for (const [url, expected] of [
    ['https://github.com/srl-labs/containerlab', false],
    ['https://github.com/srl-labs/containerlab/pulls', false],
    ['https://github.com/srl-labs/containerlab/pull/3660#issuecomment-1', true],
    ['https://github.com/srl-labs/containerlab/pull/3660/', true],
    ['https://github.com/srl-labs/containerlab/pull/3660/files', false],
    ['https://github.com/srl-labs/containerlab/pull/3660/commits', false],
    ['https://github.com/srl-labs/containerlab/issues/3660', false],
    ['https://github.com/fork/containerlab/pull/3660', false],
    ['https://example.com/srl-labs/containerlab/pull/3660', false],
  ] as const) assert.equal(isConversation(new URL(url), caller), expected, url);
});

test('mention completions reuse the command, argument and family aliases', () => {
  const choices = (draft: string) => complete(draft, draft.length, draft.length, models)?.options;
  assert.deepEqual(choices('@tofarev-bot ')?.map(({ label }) => label), ['review', 'help']);
  assert.deepEqual(choices('@ToFaRev re'), [{ label: 'review', text: 'review ', continue: true }]);
  assert.deepEqual(choices('@tofarev review '), [{ label: 'model=', text: 'model=', continue: true }]);
  assert.deepEqual(choices('@tofarev review model=glm-5.3'), [{
    label: 'glm-5.3-flash', text: 'glm-5.3-flash', detail: 'zai-org/GLM-5.3-Flash',
  }]);
  assert.equal(choices('@tofarev review model = gl')?.[0]?.detail, 'Latest · zai-org/GLM-5.4');
  for (const ordinary of ['@tofarev-bot', '@tofarev-bot-extra ', 'Look @tofarev ', '/tofarev ',
    '@tofarev hello', '@tofarev help ', '@tofarev\nreview', '@tofarev review model="glm 5.3"']) {
    assert.equal(choices(ordinary), undefined, ordinary);
  }
});

test('completion replaces only the selected token around the caret', () => {
  const draft = '  @tofarev review model=glx  ';
  const caret = draft.indexOf('glx') + 2;
  const selection = complete(draft, caret, caret + 1, models);
  assert.ok(selection);
  assert.equal(draft.slice(selection.start, selection.end), 'glx');
  assert.equal(draft.slice(0, selection.start) + selection.options[0]?.text + draft.slice(selection.end),
    '  @tofarev review model=glm  ');
});
