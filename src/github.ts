import { setTimeout as delay } from 'node:timers/promises';

export class GitHubError extends Error {
  constructor(public status: number) { super(`GitHub API request failed (HTTP ${status || 'network error'})`); }
}
export type GitHubUser = { id: number; login: string; type: string };
export type Comment = { id: number; body: string; user: GitHubUser | null; issue_url?: string };
export type Pull = { state: string; head: { sha: string }; base: { sha: string } };
export type PullFile = { filename: string; previous_filename?: string; patch?: string; status: string };
export type InlineAnchor = { path: string; line: number; side: 'LEFT' | 'RIGHT' };
export type InlineComment = InlineAnchor & { body: string };
export type PullReview = { id: number; body: string | null; user: GitHubUser | null; commit_id: string; state: string };
export class GitHub {
  constructor(private token: string, private transport: typeof fetch = fetch,
    private sleep: (ms: number) => Promise<unknown> = delay) {
    if (!token) throw new Error('GitHub publishing token is required');
  }
  async request<T>(method: string, path: string, body?: unknown, retries = 3): Promise<T> {
    if (path !== '/user' && !path.startsWith('/repos/') && !path.startsWith('/users/')) throw new Error('Invalid GitHub API path');
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await this.transport(`https://api.github.com${path}`, {
          method, redirect: 'error', signal: AbortSignal.timeout(30_000),
          headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch { if (attempt >= retries) throw new GitHubError(0); await this.sleep(250 * 2 ** attempt); continue; }
      if (response.ok) return await response.json() as T;
      const transient = response.status === 429 || response.status >= 500 ||
        (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0');
      if (!transient || attempt >= retries) throw new GitHubError(response.status);
      await this.sleep(Math.min(10_000, Math.max(250 * 2 ** attempt, Number(response.headers.get('retry-after') || 0) * 1000)));
    }
  }
  private async *pages<T>(url: string, maxPages = Infinity): AsyncGenerator<T> {
    for (let page = 1; page <= maxPages; page++) {
      const batch = await this.request<T[]>('GET', `${url}?per_page=100&page=${page}`);
      yield* batch;
      if (batch.length < 100) return;
    }
  }
  async comments(repo: string, pr: number) {
    const out: Comment[] = [];
    for await (const comment of this.pages<Comment>(`/repos/${repo}/issues/${pr}/comments`)) out.push(comment);
    return out;
  }
  pull(repo: string, pr: number) { return this.request<Pull>('GET', `/repos/${repo}/pulls/${pr}`); }
  pullFiles(repo: string, pr: number) { return this.pages<PullFile>(`/repos/${repo}/pulls/${pr}/files`, 30); }
  reviews(repo: string, pr: number) { return this.pages<PullReview>(`/repos/${repo}/pulls/${pr}/reviews`); }
  createReview(repo: string, pr: number, head: string, body: string, comments: InlineComment[]) {
    return this.request<PullReview>('POST', `/repos/${repo}/pulls/${pr}/reviews`, { commit_id: head, event: 'COMMENT', body, comments }, 0);
  }
  authenticatedUser() { return this.request<GitHubUser>('GET', '/user'); }
  comment(repo: string, id: number) { return this.request<Comment>('GET', `/repos/${repo}/issues/comments/${id}`); }
  update(repo: string, id: number, body: string) { return this.request<Comment>('PATCH', `/repos/${repo}/issues/comments/${id}`, { body }); }
  create(repo: string, pr: number, body: string) { return this.request<Comment>('POST', `/repos/${repo}/issues/${pr}/comments`, { body }, 0); }
}
