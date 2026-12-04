import type { Config } from './config.js';
import { GitHub, type InlineAnchor, type Pull, type PullFile, type PullReview } from './github.js';
import { RelativePath, type Finding, type Request } from './types.js';
import { renderInlineFinding } from './report.js';
import { isPublisher } from './requests.js';

type Location = Finding['location'];

function changedLine(patch: string, location: Location): number | undefined {
  let left = 0, right = 0, leftEnd = 0, rightEnd = 0;
  let line: number | undefined;
  let inHunk = false;
  for (const text of patch.split(/\r?\n/)) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text);
    if (header) {
      left = Number(header[1]); right = Number(header[3]);
      leftEnd = left + Number(header[2] ?? 1); rightEnd = right + Number(header[4] ?? 1);
      line = undefined;
      inHunk = true;
      continue;
    }
    if (!inHunk || text === '\\ No newline at end of file') continue;
    const side = text[0];
    if (side !== ' ' && side !== '+' && side !== '-') { inHunk = false; continue; }
    const changed = side === '+' && location.revision === 'head' ? right : side === '-' && location.revision === 'base' ? left : 0;
    if (changed >= location.start && changed <= location.end) line ??= changed;
    if (side !== '+') left++;
    if (side !== '-') right++;
    if (left > leftEnd || right > rightEnd) inHunk = false;
    if (left === leftEnd && right === rightEnd) {
      if (line !== undefined) return line;
      inHunk = false;
    }
  }
  return undefined;
}

export function diffAnchor(location: Location, files: readonly PullFile[]): InlineAnchor | undefined {
  const head = location.revision === 'head';
  let result: InlineAnchor | undefined;
  for (const file of files) {
    const match = head ? file.status !== 'removed' && file.filename === location.path
      : file.status !== 'added' && (file.previous_filename ?? file.filename) === location.path;
    if (!match || typeof file.patch !== 'string' || !RelativePath.safeParse(file.filename).success) continue;
    const line = changedLine(file.patch, location);
    if (line === undefined) continue;
    if (result) return undefined;
    result = { path: file.filename, side: head ? 'RIGHT' : 'LEFT', line };
  }
  return result;
}

function sameComparison(pull: Pull | undefined, request: Request) {
  return pull?.state === 'open' && pull.head.sha === request.head && pull.base.sha === request.base;
}

type Publication = { reviewId?: number; inlineNotice?: string; pull: Pull | undefined };

export async function publishInlineReview(api: GitHub, c: Config, request: Request, commentId: number,
  pull: Pull | undefined, findings: readonly Finding[], recordAttempt: () => Promise<void>): Promise<Publication> {
  const { repository, pr, head } = request;
  if (!head || (!request.inlineAttempted && (!findings.length || !sameComparison(pull, request)))) return { pull };
  const marker = `<!-- tofarev:review:${request.key}:${head} -->`;
  const matches = (review: PullReview) => isPublisher(review.user, c) && review.state === 'COMMENTED' &&
    review.commit_id === head && review.body?.startsWith(`${marker}\n`) && Number.isSafeInteger(review.id) && review.id > 0;
  const findReview = async () => {
    for await (const review of api.reviews(repository, pr)) if (matches(review)) return review.id;
    return undefined;
  };
  const unconfirmed = () => ({ pull, inlineNotice: 'Inline review publication could not be confirmed.' });

  let comments;
  try {
    const reviewId = await findReview();
    if (reviewId) return { pull, reviewId };
    if (request.inlineAttempted) return unconfirmed();

    const paths = new Set(findings.map(({ location }) => location.path));
    const files: PullFile[] = [];
    for await (const file of api.pullFiles(repository, pr)) {
      if (paths.has(file.filename) || (file.previous_filename && paths.has(file.previous_filename))) files.push(file);
    }
    pull = await api.pull(repository, pr);
    if (!sameComparison(pull, request)) return { pull };
    comments = findings.flatMap(finding => {
      const anchor = diffAnchor(finding.location, files);
      return anchor ? [{ ...anchor, body: renderInlineFinding(request, finding) }] : [];
    });
  } catch {
    return unconfirmed();
  }
  if (!comments.length) return { pull };

  // Persist the attempt before the remote create. A runner retry can then reconcile it without a second POST.
  await recordAttempt();
  const statusUrl = `https://github.com/${repository}/pull/${pr}#issuecomment-${commentId}`;
  const body = `${marker}\nToFaRev reviewed \`${head.slice(0, 12)}\`. [Full report](${statusUrl}).`;
  try {
    const review = await api.createReview(repository, pr, head, body, comments);
    if (matches(review)) return { pull, reviewId: review.id };
  } catch { /* Reconcile a possible write before reporting the outcome. */ }
  const reviewId = await findReview().catch(() => undefined);
  return reviewId ? { pull, reviewId } : unconfirmed();
}
