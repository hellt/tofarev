import { readFile } from 'node:fs/promises';
import { parseModelRegistry, resolveReviewModel } from './model-registry.js';
import { ModelId } from './models.js';

export async function loadModelRegistry() {
  return parseModelRegistry(await readFile(new URL('../../models.yaml', import.meta.url), 'utf8'));
}

export async function selectReviewModel(defaultModel = 'glm', requested?: string) {
  const override = requested?.trim();
  if (!override && ModelId.safeParse(defaultModel).success) return { id: defaultModel };
  return resolveReviewModel(override || defaultModel, await loadModelRegistry());
}
