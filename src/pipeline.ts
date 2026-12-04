import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import type { Config } from './config.js';
import { GitHub, type Pull } from './github.js';
import { admit, beginRequest, isPublisher, marker, parseMarker, replyWithHelp, statusBody, publishedSessionUrl, verifyPublisher } from './requests.js';
import { policyHash } from './review-policy.js';
import { fetchSource, snapshot } from './source.js';
import { ManifestSchema, RequestSchema, ReviewOutputSchema, SessionUrl, SourceFileSchema, validateLocations } from './types.js';
import { formatInlineCode, renderReport } from './report.js';
import { publishInlineReview } from './inline-review.js';
import { allowedSessionUrl } from './pages.js';

export const PreparedSchema = z.strictObject({ request: RequestSchema, commentId: z.number().int().positive(),
  manifest: ManifestSchema.nullable(), ready: z.boolean() });
export type Prepared = z.infer<typeof PreparedSchema>;
export async function prepare(event: unknown, eventName: string, c: Config, api: GitHub, work: string, runUrl: string,
  fixtureRemote?: string): Promise<Prepared | null> {
  const admission = admit(event, eventName, c); if (!admission) return null;
  if (admission.verb === 'help') { await replyWithHelp(api, c, admission); return null; }
  const start = await beginRequest(api, c, admission, await policyHash(), runUrl);
  if (!start || start.skip) return null;
  const p: Prepared = { request: start.request, commentId: start.commentId, manifest: null, ready: false };
  await mkdir(work, { recursive: true });
  try {
    await fetchSource(path.join(work, 'git'), p.request, fixtureRemote);
    p.manifest = await snapshot(path.join(work, 'git'), path.join(work, 'source'), p.request, c);
    p.request.mergeBase = p.manifest.mergeBase;
    await api.update(c.repository, p.commentId, statusBody(p.request, 'Reviewing the recorded pull request revision.'));
    p.ready = true;
  } catch {
    p.request.state = 'failed';
    await api.update(c.repository, p.commentId, statusBody(p.request, 'Source preparation failed. No complete review is available.'));
  }
  const manifest = p.manifest;
  if (manifest) {
    function* locations() {
      for (const file of manifest!.files) yield JSON.stringify(file) + '\n';
    }
    await pipeline(locations(), createWriteStream(path.join(work, 'locations.jsonl')));
  }
  await writeFile(path.join(work, 'prepared.json'), JSON.stringify({ ...p,
    manifest: manifest ? { ...manifest, files: [], changed: [], notes: manifest.notes.slice(0, 100) } : null,
  }));
  return p;
}

export async function readPrepared(work: string, output?: unknown): Promise<Prepared> {
  const p = PreparedSchema.parse(await readJson(path.join(work, 'prepared.json')));
  const value = ReviewOutputSchema.safeParse(output);
  const findings = value.success ? value.data.result?.findings : undefined;
  if (!p.manifest || p.manifest.files.length || !findings?.length) return p;
  const wanted = new Set(findings.map(({ location }) => `${location.revision}:${location.path}`));
  const input = createReadStream(path.join(work, 'locations.jsonl'));
  const lines = createInterface({ input });
  try {
    for await (const line of lines) {
      const location = SourceFileSchema.parse(JSON.parse(line));
      if (wanted.delete(`${location.revision}:${location.path}`)) p.manifest.files.push(location);
      if (!wanted.size) break;
    }
  } finally { lines.close(); input.destroy(); }
  return p;
}
async function publicationContext(prepared: unknown, c: Config, api: GitHub) {
  const p = PreparedSchema.parse(prepared); const r = p.request;
  if (r.repository !== c.repository || r.repositoryId !== c.repositoryId || !p.ready) throw new Error('Publication context mismatch');
  if (!p.manifest || p.manifest.head !== r.head || p.manifest.base !== r.base || p.manifest.mergeBase !== r.mergeBase) throw new Error('Source manifest mismatch');
  const comment = await api.comment(r.repository, p.commentId);
  const current = isPublisher(comment.user, c) && parseMarker(comment, c, r);
  if (!current || current.head !== r.head || current.base !== r.base || current.mergeBase !== r.mergeBase || current.runUrl !== r.runUrl ||
    current.policy !== r.policy || current.model !== r.model || current.modelId !== r.modelId) throw new Error('Publication marker mismatch');
  if (current.state === 'running') await verifyPublisher(api, c);
  return { p, r, current, comment, sessionUrl: publishedSessionUrl(comment.body) };
}
export async function progress(prepared: unknown, session: unknown, c: Config, api: GitHub) {
  const url = z.strictObject({ url: SessionUrl }).parse(session).url;
  if (!c.shareSessions) return { skipped: true };
  if (!allowedSessionUrl(url, c)) throw new Error('Session URL does not match trusted Pages configuration');
  const { p, r, current } = await publicationContext(prepared, c, api);
  if (current.state !== 'running') return { skipped: true };
  await api.update(r.repository, p.commentId, statusBody(current, 'Reviewing the recorded pull request revision.', url));
  return { skipped: false };
}
export async function publish(prepared: unknown, output: unknown, c: Config, api: GitHub, reviewJobStatus?: string) {
  const { p, r, current, comment, sessionUrl: existingSessionUrl } = await publicationContext(prepared, c, api);
  if (current.state !== 'running') return { skipped: true };
  const parsed = ReviewOutputSchema.safeParse(output);
  const value = parsed.success ? parsed.data : { result: null, failed: true, notes: ['Reviewer result was unavailable or invalid.'] };
  if (value.sessionUrl && !allowedSessionUrl(value.sessionUrl, c)) delete value.sessionUrl;
  const retainedSessionUrl = existingSessionUrl && allowedSessionUrl(existingSessionUrl, c) ? existingSessionUrl : undefined;
  const notes = [...value.notes];
  if (reviewJobStatus && reviewJobStatus !== 'success') notes.push('Reviewer job did not complete successfully.');
  if (value.failed) notes.push('Reviewer did not complete successfully.');
  let pull: Pull | undefined;
  try { pull = await api.pull(r.repository, r.pr); }
  catch { notes.push('Unable to check whether newer commits are present.'); }
  const checked = value.result && p.manifest ? formatInlineCode(validateLocations(value.result, p.manifest)) : null;
  const inline = await publishInlineReview(api, c, current, p.commentId, pull, checked?.findings ?? [], async () => {
    const attempting = { ...current, inlineAttempted: true };
    await api.update(r.repository, p.commentId, comment.body.replace(/^[^\n]+/, marker(attempting)));
    current.inlineAttempted = true;
  });
  const rendered = renderReport(current, value.result, p.manifest, { notes, currentHead: inline.pull?.head?.sha, currentBase: inline.pull?.base?.sha,
    reviewId: inline.reviewId, inlineNotice: inline.inlineNotice, maxBytes: c.limits.reportBytes, model: value.model, modelError: value.modelError,
    sessionUrl: c.shareSessions ? value.sessionUrl ?? retainedSessionUrl : undefined, sharingEnabled: c.shareSessions,
    sessionSyncPending: Boolean(value.sessionSyncPending || (c.shareSessions && retainedSessionUrl && !value.sessionUrl)) });
  await api.update(r.repository, p.commentId, rendered.body);
  return { skipped: false, state: rendered.request.state };
}
export async function readJson(file: string, maxBytes = 20_000_000): Promise<unknown> {
  const { stat } = await import('node:fs/promises');
  if ((await stat(file)).size > maxBytes) throw new Error('Input exceeds size limit');
  return JSON.parse(await readFile(file, 'utf8'));
}
