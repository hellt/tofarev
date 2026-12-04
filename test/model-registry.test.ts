import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { parseModelRegistry, resolveReviewModel } from '../src/model-registry.js';

test('the checkout and review container use grouped model options', async () => {
  const registry = parseModelRegistry(await readFile('models.yaml', 'utf8'));
  assert.deepEqual(registry.get('glm'), { selector: 'glm', id: 'zai-org/GLM-5.4', family: true });
  assert.deepEqual(registry.get('glm-5.4'), { selector: 'glm-5.4', id: 'zai-org/GLM-5.4', family: false });
  assert.ok(registry.get('kimi')?.family && registry.get('deepseek')?.family);
  assert.match(await readFile('Dockerfile', 'utf8'), /^COPY models\.yaml \.\/$/m);
  assert.match(await readFile('.dockerignore', 'utf8'), /^!models\.yaml$/m);
});

test('the model registry rejects invalid IDs, incomplete families and colliding selectors', () => {
  assert.throws(() => parseModelRegistry('models: { glm: { latest: GLM, glm-5: GLM } }'));
  assert.throws(() => parseModelRegistry('models: { glm: { glm-5: zai/GLM-5 } }'), /versioned entry/);
  assert.throws(() => parseModelRegistry('models: { glm: { latest: zai/GLM-4, glm-5: zai/GLM-5 } }'), /versioned entry/);
  assert.throws(() => parseModelRegistry('models: { glm: { latest: zai/GLM-5, GLM: zai/GLM-5 } }'), /Duplicate/);
  assert.throws(() => parseModelRegistry(`models:
  glm: { latest: zai/GLM-5, glm-5: zai/GLM-5 }
  kimi: { latest: moonshot/Kimi-3, GLM-5: moonshot/Kimi-3 }
`), /Duplicate/);
  assert.throws(() => parseModelRegistry('models: { glm: {}, glm: {} }'), /unique/i);
});

test('review model selectors prefer the registry and retain unambiguous legacy spellings', async () => {
  const registry = parseModelRegistry(await readFile('models.yaml', 'utf8'));
  for (const [selector, id] of [
    ['glm', 'zai-org/GLM-5.4'], ['kimi', 'moonshotai/Kimi-K3.1-Pro'],
    ['glm-5.3-flash', 'zai-org/GLM-5.3-Flash'], ['glm 5.3', 'zai-org/GLM-5.3'],
    ['Z.AI/GLM-5.3', 'zai-org/GLM-5.3'], ['zai-org/GLM-5.3', 'zai-org/GLM-5.3'],
    ['deepseek v4.1 flash', 'deepseek-ai/DeepSeek-V4.1-Flash-1017'],
  ] as const) assert.deepEqual(resolveReviewModel(selector, registry), { id }, selector);
  for (const selector of ['flash', 'glm 9', 'unknown/glm-5.3', 'moonshotai/Kimi-K2.6']) {
    const result = resolveReviewModel(selector, registry);
    assert.ok('error' in result, selector);
    assert.match(result.error, /Supported selectors: .*`glm`/);
  }
});
