import { z } from 'zod';
import type { Config } from './config.js';
import { GitHub, GitHubError, type Comment, type GitHubUser } from './github.js';
import { RequestSchema, type Request, Sha, SessionUrl } from './types.js';
import { ModelId } from './models.js';
import { BOT_LOGIN } from './command-syntax.js';
import { parseCommand, type Command } from './commands.js';
import { loadModelRegistry, selectReviewModel } from './review-models.js';
export { parseCommand } from './commands.js';

const Event = z.object({ action: z.literal('created'), repository: z.object({ id: z.number().int(), full_name: z.string() }),
  issue: z.object({ number: z.number().int().positive(), pull_request: z.object({}).passthrough() }),
  comment: z.object({ id: z.number().int().positive(), body: z.string(), user: z.object({
    id: z.number().int().positive(), login: z.string(), type: z.literal('User'),
  }) }) });
type RequestIdentity = Pick<Request, 'repository' | 'repositoryId' | 'pr' | 'triggerId' | 'key'>;
export type Admission = RequestIdentity & Command & { author: string; authorId: number; body: string };
export function admit(event: unknown, eventName: string, c: Config): Admission | null {
  const parsed = Event.safeParse(event); if (eventName !== 'issue_comment' || !parsed.success) return null;
  const e = parsed.data;
  const user = e.comment.user;
  const command = parseCommand(e.comment.body);
  if (e.repository.full_name !== c.repository || e.repository.id !== c.repositoryId ||
    !command || user.id === c.botUserId || user.login.toLowerCase() === BOT_LOGIN ||
    !c.allowedUsers.some(u => u.toLowerCase() === user.login.toLowerCase())) return null;
  return { repository: c.repository, repositoryId: c.repositoryId, pr: e.issue.number,
    triggerId: e.comment.id, key: `${c.repositoryId}:${e.comment.id}`, author: user.login,
    authorId: user.id, body: e.comment.body.trim(), ...command };
}

export function isPublisher(user: GitHubUser | null, c: Config) {
  return c.botUserId !== undefined && user?.type === 'User' && user.id === c.botUserId;
}

export async function verifyPublisher(api: GitHub, c: Config) {
  if (!c.botUserId) throw new Error('Configure the numeric tofarev-bot user ID');
  const user = await api.authenticatedUser();
  if (!isPublisher(user, c) || user.login.toLowerCase() !== BOT_LOGIN) throw new Error('GitHub publishing account mismatch');
}

export function marker(request: Request): string { return `<!-- tofarev:v1:${Buffer.from(JSON.stringify(RequestSchema.parse(request))).toString('base64')} -->`; }
export function parseMarker(comment: Comment, c: Config, a: RequestIdentity): Request | null {
  const legacyApp = comment.user?.type === 'Bot' && comment.user.login === `${c.appSlug}[bot]`;
  if (!isPublisher(comment.user, c) && !legacyApp) return null;
  const encoded = comment.body.match(/^<!-- tofarev:v1:([A-Za-z0-9+/=]+) -->(?:\r?\n|$)/)?.[1];
  if (!encoded || encoded.length > 8192) return null;
  try {
    const r = RequestSchema.parse(JSON.parse(Buffer.from(encoded, 'base64').toString()));
    if (r.key !== a.key || r.repository !== a.repository || r.repositoryId !== a.repositoryId ||
      r.pr !== a.pr || r.triggerId !== a.triggerId) return null;
    return r;
  } catch { return null; }
}
async function findRequest(api: GitHub, c: Config, a: RequestIdentity) {
  for (const comment of await api.comments(a.repository, a.pr)) {
    const request = parseMarker(comment, c, a);
    if (request) return { request, commentId: comment.id, legacy: !isPublisher(comment.user, c) };
  }
  return null;
}
// Read only the known status-link label, after verifying bot/request identity.
export function publishedSessionUrl(body: string): string | undefined {
  const candidate = body.match(/\[(?:Session log|Live OpenCode session)\]\(([^)\s]+)\)/)?.[1];
  const parsed = SessionUrl.safeParse(candidate);
  return parsed.success ? parsed.data : undefined;
}
const BRAND_ASSETS = 'https://raw.githubusercontent.com/hellt/tofarev/11341daf301af9b89b711528df08d0a9e9139bca/assets';
const POWERED_BY = `Powered by <a href="https://tokenfactory.nebius.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="${BRAND_ASSETS}/nebius-token-factory-dark.svg"><img src="${BRAND_ASSETS}/nebius-token-factory-light.svg" alt="Nebius Token Factory" height="22" align="absmiddle"></picture></a>`;
// Vendor marks from the Token Factory model catalog, pinned like the logo above.
export const MODEL_ASSETS = 'https://raw.githubusercontent.com/hellt/tofarev/d96b303fbc990c17fe00a26db4ccc405e7e3bc61/assets/models';
export const VENDOR_NAMES: Record<string, string> = { 'zai-org': 'Z.ai', moonshotai: 'Moonshot AI', 'deepseek-ai': 'DeepSeek' };
// "Powered by <Token Factory> · <vendor mark> GLM-5.3" once the model is known.
export function footer(model?: string, assets = MODEL_ASSETS): string {
  if (!model) return POWERED_BY;
  const [vendor, name] = ModelId.parse(model).split('/') as [string, string];
  const mark = VENDOR_NAMES[vendor] ? `<img src="${assets}/${vendor}.svg" alt="${VENDOR_NAMES[vendor]}" title="${VENDOR_NAMES[vendor]}" height="20" align="absmiddle"> ` : '';
  return `${POWERED_BY} &nbsp;·&nbsp; ${mark}${subtle(name)}`;
}
// GitHub Markdown has no colour syntax; its math renderer is the only way to show grey text.
// The $`...`$ form keeps the TeX away from Markdown escaping, so only TeX's `_` needs escaping
// (a model name is limited to letters, digits, `_`, `.` and `-` by ModelId).
export function subtle(text: string): string {
  return `$\`\\color{gray}\\textsf{${text.replaceAll('_', '\\_')}}\`$`;
}
export const FOOTER = footer();
export function statusBody(r: Request, message: string, sessionUrl?: string) {
  if (sessionUrl) SessionUrl.parse(sessionUrl);
  return `${marker(r)}\n## ToFaRev review — ${r.state}\n\n${message}\n\n${sessionUrl ? `[Session log](${sessionUrl}) · ` : ''}[Workflow run](${r.runUrl})\n\n---\n${FOOTER}`;
}

async function currentTrigger(api: GitHub, a: Admission) {
  const trigger = await api.comment(a.repository, a.triggerId);
  return trigger.id === a.triggerId && trigger.user?.type === 'User' && trigger.user.id === a.authorId &&
    trigger.user.login.toLowerCase() === a.author.toLowerCase() && trigger.body.trim() === a.body &&
    trigger.issue_url === `https://api.github.com/repos/${a.repository}/issues/${a.pr}`;
}

export async function replyWithHelp(api: GitHub, c: Config, a: Admission) {
  if (a.verb !== 'help' || !await currentTrigger(api, a)) return;
  await verifyPublisher(api, c);
  const tag = `<!-- tofarev:help:${a.key} -->`;
  const posted = async () => (await api.comments(a.repository, a.pr)).some(comment =>
    isPublisher(comment.user, c) && comment.body.startsWith(`${tag}\n`));
  if (await posted()) return;
  const options = await loadModelRegistry();
  const choices = [...options.values()].map(({ selector, id }) => `- \`${selector}\` → \`${id}\``).join('\n');
  const body = `${tag}\n## ToFaRev commands\n\n` +
    '`@tofarev-bot review [model=<selector>]` starts a review. `@tofarev review` and `/tofarev review` also work.\n\n' +
    '`@tofarev-bot help` lists commands and model selectors.\n\n' + choices;
  try { await api.create(a.repository, a.pr, body); }
  catch (error) { if (!await posted()) throw error; }
}

export async function beginRequest(api: GitHub, c: Config, a: Admission, policy: string, runUrl: string) {
  if (a.verb !== 'review' || !await currentTrigger(api, a)) return null;
  const existing = await findRequest(api, c, a);
  if (existing && ['completed', 'partial'].includes(existing.request.state)) return { ...existing, skip: true };
  if (existing?.legacy) {
    console.warn(`Recover the App-owned ToFaRev request from ${existing.request.runUrl}`);
    return { ...existing, skip: true };
  }
  await verifyPublisher(api, c);
  let head: string | null = existing?.request.head ?? null;
  let base: string | null = existing?.request.base ?? null;
  let failed = false;
  try {
    const pr = await api.pull(a.repository, a.pr);
    if (pr.state !== 'open') failed = true;
    else { head ??= Sha.parse(pr.head.sha); base ??= Sha.parse(pr.base.sha); }
  } catch (e) { if (e instanceof GitHubError && e.status === 404) failed = true; else throw e; }
  const selected = existing?.request.modelId ? { id: existing.request.modelId }
    : failed ? undefined : await selectReviewModel(c.model, a.model);
  const modelError = selected && 'error' in selected ? selected.error : undefined;
  const modelId = selected && 'id' in selected ? selected.id : undefined;
  const request = RequestSchema.parse({ version: 1, key: a.key, repository: a.repository, repositoryId: a.repositoryId,
    pr: a.pr, triggerId: a.triggerId, head, base, mergeBase: existing?.request.mergeBase ?? null,
    policy, runUrl, state: failed || modelError ? 'failed' : 'running', model: a.model, modelId,
    inlineAttempted: existing?.request.inlineAttempted });
  const body = statusBody(request, failed ? 'Review could not proceed because the pull request is closed or unavailable.'
    : modelError ? modelError : `Review queued with \`${modelId}\`.`);
  const skip = request.state === 'failed';
  if (existing) { await api.update(a.repository, existing.commentId, body); return { request, commentId: existing.commentId, skip }; }
  for (let attempt = 0; ; attempt++) {
    try { const comment = await api.create(a.repository, a.pr, body); return { request, commentId: comment.id, skip }; }
    catch (e) {
      if (!(e instanceof GitHubError) || (e.status !== 0 && e.status !== 429 && e.status < 500)) throw e;
      const recovered = await findRequest(api, c, a);
      if (recovered) return { ...recovered, skip: skip || recovered.legacy || recovered.request.state !== 'running' };
      if (attempt >= 3) throw e;
    }
  }
}
