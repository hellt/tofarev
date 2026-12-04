import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { ResultSchema } from './types.js';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export async function policyText() { return readFile(path.join(root, 'prompts/containerlab-review.md'), 'utf8'); }
export async function policyHash() { return createHash('sha256').update(await policyText()).digest('hex'); }
export const contract = `First provide a complete, readable Markdown review: a summary table ordered P0-P4, details for each finding (location, problem, trigger, impact, correction), and honest coverage notes. Use headings, complete sentences, and inline code for symbols, filenames, commands, environment variables, and configuration keys. Include a diagram only when useful. Describe the same findings as the JSON.\nThen emit the machine result in one FINAL fenced json block matching this schema, with no text after it:\n${JSON.stringify(z.toJSONSchema(ResultSchema))}\nPriorities: P0 catastrophic/severe security blocker; P1 high-impact merge blocker; P2 correctness/reliability defect; P3 minor defect; P4 optional actionable improvement.\nUse revision 'base' for removed lines (the comparison merge base), 'head' otherwise. Diagrams use plain flowchart edges or sequenceDiagram participants/messages only. Use inline code in JSON text fields when referring to symbols. Use the supplied immutable GitHub link roots in Markdown file references, with URL-encoded paths and #Lstart-Lend anchors. Do not put publishing metadata or URLs in the JSON.`;
export function parseReviewResult(text: string) {
  const blocks = [...text.matchAll(/^```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*(?=\r?\n|$)/gm)];
  const last = blocks.at(-1);
  if (last && text.slice(last.index! + last[0].length).trim()) throw new Error('Result must end with its JSON block');
  return ResultSchema.parse(JSON.parse(last ? last[1]! : text));
}

