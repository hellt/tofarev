import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { resolveReviewModel } from '../src/model-registry.js';
import { loadModelRegistry } from '../src/review-models.js';

const doc = await readFile('docs/models.md', 'utf8');

test('model documentation links to the grouped registry and report docs', async () => {
  assert.match(doc, /\]\(\.\.\/models\.yaml\)/);
  for (const [, target] of doc.matchAll(/\]\(([^):#]+)\)/g)) await access(path.join('docs', target!));
});

test('model examples resolve against the deployed registry', async () => {
  const registry = await loadModelRegistry();
  const examples = doc.split('\n## Examples\n')[1]!.split('\n## ')[0]!;
  const checked = new Set<string>();
  for (const row of examples.split('\n').filter(line => line.startsWith('| `'))) {
    const [selectors, expected] = row.slice(2, -2).split(' | ');
    for (const [, selector] of selectors!.matchAll(/`([^`]+)`/g)) {
      const result = resolveReviewModel(selector!, registry);
      if (expected === 'Error with supported selectors') {
        assert.ok('error' in result, selector);
        assert.match(result.error, /Supported selectors/);
      } else assert.deepEqual(result, { id: expected!.slice(1, -1) }, selector);
      checked.add(selector!);
    }
  }
  for (const alias of registry.keys()) assert.ok(checked.has(alias), `${alias} has no example`);
});
