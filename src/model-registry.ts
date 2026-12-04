import { parse } from 'yaml';
import { z } from 'zod';
import { ModelId, Selector, resolveModel, type Resolution } from './models.js';

const Alias = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/);
const Registry = z.strictObject({ models: z.record(Alias, z.record(Alias, ModelId)) });
export type ModelOption = { selector: string; id: string; family: boolean };
export type ModelRegistry = ReadonlyMap<string, ModelOption>;

export function parseModelRegistry(text: string): ModelRegistry {
  const { models } = Registry.parse(parse(text, { maxAliasCount: 0 }));
  const options = new Map<string, ModelOption>();
  function add(alias: string, id: string, family: boolean) {
    const selector = alias.toLowerCase();
    if (selector === 'latest' || options.has(selector)) throw new Error(`Duplicate or reserved model selector: ${alias}`);
    options.set(selector, { selector, id, family });
  }
  for (const [family, { latest, ...versions }] of Object.entries(models)) {
    if (!latest || !Object.values(versions).includes(latest)) throw new Error(`Model family ${family} needs a versioned entry for latest`);
    add(family, latest, true);
    for (const [alias, id] of Object.entries(versions)) add(alias, id, false);
  }
  if (!options.size) throw new Error('Model registry is empty');
  return options;
}

export function resolveReviewModel(selector: string, registry: ModelRegistry): Resolution {
  const wanted = Selector.safeParse(selector);
  if (!wanted.success) return { error: 'Model selector is not valid.' };
  const key = wanted.data.toLowerCase();
  const option = registry.get(key);
  if (option) return { id: option.id };

  const ids = [...new Set([...registry.values()].map(({ id }) => id))];
  const exact = ids.find(id => id.toLowerCase() === key);
  if (exact) return { id: exact };
  const result = resolveModel(wanted.data, ids.map(id => ({ id, created: 0 })), true);
  if ('id' in result) return result;

  return { error: `${result.error} Supported selectors: ${[...registry.keys()].map(alias => `\`${alias}\``).join(', ')}.` };
}
