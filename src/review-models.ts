import { readFile } from 'node:fs/promises';
import { parseModelRegistry, resolveReviewModel } from './model-registry.js';
import { ModelId } from './models.js';

export async function loadModelRegistry() {
  return parseModelRegistry(await readFile(new URL('../../models.yaml', import.meta.url), 'utf8'));
}

export async function selectReviewModel(defaultModel: string, requested?: string) {
  if (!requested?.trim() && ModelId.safeParse(defaultModel).success) return { id: defaultModel };
  return resolveReviewModel(requested?.trim() || defaultModel, await loadModelRegistry());
}
