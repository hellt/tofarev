import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonrepair } from 'jsonrepair';
import { z } from 'zod';
import { ResultSchema } from './types.js';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export async function policyText() { return readFile(path.join(root, 'prompts/containerlab-review.md'), 'utf8'); }
const rangeSchema = ResultSchema.required({ summary: true });
export const contract = `Return one JSON object matching this schema. Use raw JSON or one fenced json block.\n${JSON.stringify(z.toJSONSchema(rangeSchema))}\nFindings and coverage refer to the current diff range. In summary, explain the main changes in two or three short, factual sentences. Carry forward important changes from the previous summary and update it with evidence from this range. Describe changes and their effect, and include a summary even when there are no findings. Avoid verdicts, unverified claims about intent, and claims that tests ran.\nPriorities: P0 catastrophic or severe security blocker. P1 high-impact merge blocker. P2 correctness or reliability defect. P3 minor defect. P4 optional actionable improvement.\nUse revision 'base' for removed lines at the comparison merge base and 'head' otherwise. Use plain flowchart edges or sequenceDiagram participants and messages for useful diagrams. Use inline code in text fields for symbols. Keep publishing metadata and URLs out of the result.`;
export async function policyHash() { return createHash('sha256').update(await policyText()).update('\0').update(contract).digest('hex'); }
export function parseReviewResult(text: string) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```json[ \t]*\r?\n([\s\S]*?)\r?\n```$/);
  const source = fenced?.[1] ?? trimmed;
  try { return ResultSchema.parse(JSON.parse(source)); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return ResultSchema.parse(JSON.parse(jsonrepair(source)));
  }
}

