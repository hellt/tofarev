import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { GitHub } from '../src/github.js';
import { admit, beginRequest, marker, parseMarker, publishedSessionUrl } from '../src/requests.js';
import { prepare } from '../src/pipeline.js';
import type { Request } from '../src/types.js';

export function event(user = 'hellt'): any {
  return { action: 'created', repository: { id: 290960521, full_name: 'srl-labs/containerlab' },
    issue: { number: 42, pull_request: {} }, comment: { id: 7, body: '/tofarev review', user: { id: 10, login: user, type: 'User' } } };
}
export const bot = { id: 17, login: 'tofarev', type: 'User' };
const legacyApp = { id: 18, login: 'tofarev[bot]', type: 'Bot' };
const configured = config({ botUserId: bot.id });
export const request: Request = { version: 1, key: '290960521:7', repository: 'srl-labs/containerlab', repositoryId: 290960521,
  pr: 42, triggerId: 7, head: 'a'.repeat(40), base: 'b'.repeat(40), mergeBase: 'c'.repeat(40),
  policy: 'd'.repeat(64), runUrl: 'https://github.com/srl-labs/containerlab/actions/runs/1', state: 'running' };
test('admission uses comment identity and exact command, never sender or PR config', () => {
  for (const name of config().allowedUsers) assert.ok(admit(event(name), 'issue_comment', config()));
  assert.ok(admit(event('FloSch62'), 'issue_comment', config()));
  assert.ok(admit(event('HELLT'), 'issue_comment', config()));
  assert.equal(admit(event('other'), 'issue_comment', config()), null);
  for (const edit of [(e: any) => e.comment.body = 'quote /tofarev review', (e: any) => e.action = 'edited',
    (e: any) => delete e.issue.pull_request, (e: any) => e.repository.id++, (e: any) => e.repository.full_name = 'other/repo',
    (e: any) => e.comment.user.type = 'Bot']) {
    const e = event(); edit(e); assert.equal(admit(e, 'issue_comment', config()), null);
  }
  assert.equal(admit(event(), 'pull_request_review_comment', config()), null);
  const e = event(); e.comment.body = ' \n/tofarev review\n '; assert.ok(admit(e, 'issue_comment', config()));
  e.comment.body = '@tofarev help';
  assert.equal(admit(e, 'issue_comment', configured)?.verb, 'help');
  e.comment.user.id = bot.id;
  assert.equal(admit(e, 'issue_comment', configured), null);
});
test('status markers require the bot author and expected request identity', () => {
  const comment = { id: 8, user: bot, body: marker(request) };
  const a = admit(event(), 'issue_comment', configured)!;
  assert.deepEqual(parseMarker(comment, configured, a), request);
  assert.deepEqual(parseMarker({ ...comment, user: legacyApp }, configured, a), request);
  assert.equal(parseMarker({ ...comment, user: { ...bot, id: 100 } }, configured, a), null);
  assert.equal(parseMarker({ ...comment, user: { ...legacyApp, login: 'other[bot]' } }, configured, a), null);
  assert.equal(parseMarker(comment, configured, { ...a, key: '290960521:8' }), null);
});
test('completed request avoids PR resolution and preserves report', async () => {
  const calls: string[] = [];
  const api = new GitHub('secret', (async (url: string) => {
    calls.push(url);
    return Response.json(url.includes('/issues/comments/7') ? { ...event().comment, issue_url: 'https://api.github.com/repos/srl-labs/containerlab/issues/42' } :
      [{ id: 8, user: legacyApp, body: marker({ ...request, state: 'completed' }) }]);
  }) as typeof fetch);
  const result = await beginRequest(api, configured, admit(event(), 'issue_comment', configured)!, request.policy, request.runUrl);
  assert.equal(result?.skip, true); assert.equal(calls.length, 2);
});
test('ambiguous creation is recovered without duplicate POST and transient GET retries are bounded', async () => {
  let created = false, posts = 0, gets = 0;
  const api = new GitHub('do-not-leak', (async (url: string, init: RequestInit) => {
    if (url.endsWith('/user')) return Response.json(bot);
    if (url.includes('/issues/comments/7')) return Response.json({ ...event().comment, issue_url: 'https://api.github.com/repos/srl-labs/containerlab/issues/42' });
    if (url.includes('/pulls/')) { gets++; if (gets === 1) return new Response('', { status: 500 }); return Response.json({ state: 'open', head: { sha: request.head }, base: { sha: request.base } }); }
    if (init.method === 'POST') { posts++; created = true; throw new Error('lost response do-not-leak'); }
    return Response.json(created ? [{ id: 8, user: bot, body: marker(request) }] : []);
  }) as typeof fetch, async () => {});
  assert.equal((await beginRequest(api, configured, admit(event(), 'issue_comment', configured)!, request.policy, request.runUrl))?.commentId, 8);
  assert.equal(posts, 1); assert.equal(gets, 2);
  let retries = 0;
  const broken = new GitHub('secret', (async () => { retries++; throw new Error('secret'); }) as typeof fetch, async () => {});
  await assert.rejects(broken.pull('srl-labs/containerlab', 1), e => e instanceof Error && !e.message.includes('secret'));
  assert.equal(retries, 4);
});

test('recovery preserves source revision, paginates comments, and closed PRs fail without inference', async () => {
  for (const state of ['open', 'closed']) {
    let update: any;
    const seen: string[] = [];
    const api = new GitHub('secret', (async (url: string, init: RequestInit) => {
      seen.push(url);
      if (url.endsWith('/user')) return Response.json(bot);
      if (url.includes('/issues/comments/7')) return Response.json({ ...event().comment, issue_url: 'https://api.github.com/repos/srl-labs/containerlab/issues/42' });
      if (new URL(url).searchParams.get('page') === '1') return Response.json(Array.from({ length: 100 }, (_, id) => ({ id, body: 'unrelated', user: { type: 'User', login: 'other' } })));
      if (new URL(url).searchParams.get('page') === '2') return Response.json([{ id: 8, body: marker({ ...request, state: 'failed', modelId: 'zai-org/GLM-5.3' }), user: bot }]);
      if (url.includes('/pulls/')) return Response.json({ state, head: { sha: 'e'.repeat(40) }, base: { sha: 'f'.repeat(40) } });
      update = JSON.parse(String(init.body)); return Response.json({ id: 8 });
    }) as typeof fetch);
    const result = await beginRequest(api, configured, admit(event(), 'issue_comment', configured)!, request.policy, request.runUrl);
    assert.equal(result?.request.head, request.head);
    assert.equal(result?.request.modelId, 'zai-org/GLM-5.3');
    assert.equal(result?.skip, state === 'closed');
    assert.ok(seen.some(x => x.includes('page=2')));
    assert.match(update.body, state === 'closed' ? /closed or unavailable/ : /queued/);
  }
});

test('published session links accept known labels and validated hosting URL forms', () => {
  assert.equal(publishedSessionUrl('[Live OpenCode session](https://opncd.ai/share/test1234)'), 'https://opncd.ai/share/test1234');
  assert.equal(publishedSessionUrl('[Live OpenCode session](https://evil.example/session)'), undefined);
  assert.equal(publishedSessionUrl('[Session log](https://hellt.github.io/tofarev/sessions/290960521/123-1/)'), 'https://hellt.github.io/tofarev/sessions/290960521/123-1/');
  assert.equal(publishedSessionUrl('[Other session](https://opncd.ai/share/test1234)'), undefined);
});

test('the review command accepts one optional model selector on the same line', async () => {
  const { parseCommand } = await import('../src/requests.js');
  const ok: [string, string | undefined][] = [
    ['/tofarev review', undefined], [' \n/tofarev review\n ', undefined], ['/tofarev review model=glm5.3', 'glm5.3'],
    ['/tofarev review model=glm 5.3', 'glm 5.3'], ['/tofarev review model=z.ai/glm 5.3', 'z.ai/glm 5.3'], ['/tofarev review model = kimi k3 ', 'kimi k3'],
    ['/tofarev review model="deepseek v4.1 flash"', 'deepseek v4.1 flash'], ["/tofarev review model='GLM-5.3-Flash'", 'GLM-5.3-Flash'],
    ['/tofarev review model=deepseek-ai/DeepSeek-V4-Pro-0813', 'deepseek-ai/DeepSeek-V4-Pro-0813'],
    ['@tofarev-bot review model=glm', 'glm'], ['@ToFaRev review model=glm-5.3-flash', 'glm-5.3-flash'],
  ];
  for (const [body, model] of ok) assert.deepEqual(parseCommand(body), model ? { verb: 'review', model } : { verb: 'review' }, body);
  assert.deepEqual(parseCommand('@tofarev help'), { verb: 'help' });
  for (const body of ['/tofarev review model=', '/tofarev review model=glm\nplease', '/tofarev review now', '/tofarev review model=$(id)',
    '/tofarev review model=`glm`', '/tofarev review model=glm|kimi', `/tofarev review model=${'g'.repeat(65)}`, 'quote /tofarev review model=glm',
    '/tofarev reviewmodel=glm', '/tofarev review model=glm model=kimi', '/tofarev help', '@tofarev-bot help model=glm',
    '> @tofarev-bot review', '@tofarev-bot\nreview']) {
    assert.equal(parseCommand(body), null, body);
  }
  const e = event(); e.comment.body = '/tofarev review model=z.ai/glm 5.3';
  assert.equal(admit(e, 'issue_comment', config())?.model, 'z.ai/glm 5.3');
  e.comment.body = '/tofarev review model=glm; rm -rf /';
  assert.equal(admit(e, 'issue_comment', config()), null);
});

test('a requested model is recorded in the marker and status comment, and must match the trigger', async () => {
  const e = event(); e.comment.body = '/tofarev review model=glm 5.3';
  const a = admit(e, 'issue_comment', config())!;
  let created: any;
  const api = (body: string) => new GitHub('secret', (async (url: string, init: RequestInit) => {
    if (url.endsWith('/user')) return Response.json(bot);
    if (url.includes('/issues/comments/7')) return Response.json({ ...e.comment, body, issue_url: 'https://api.github.com/repos/srl-labs/containerlab/issues/42' });
    if (url.includes('/pulls/')) return Response.json({ state: 'open', head: { sha: request.head }, base: { sha: request.base } });
    if (init.method === 'POST') { created = JSON.parse(String(init.body)); return Response.json({ id: 9 }); }
    return Response.json([]);
  }) as typeof fetch);
  const started = await beginRequest(api('/tofarev review model=glm 5.3'), configured, a, request.policy, request.runUrl);
  assert.equal(started?.request.model, 'glm 5.3');
  assert.match(created.body, /Review queued with `zai-org\/GLM-5.3`\./);
  const comment = { id: 9, user: bot, body: created.body };
  assert.equal(parseMarker(comment, configured, a)?.modelId, 'zai-org/GLM-5.3');
  assert.equal(await beginRequest(api('/tofarev review model=kimi'), configured, a, request.policy, request.runUrl), null, 'an edited trigger is rejected');
  assert.equal(await beginRequest(api('/tofarev review'), configured, a, request.policy, request.runUrl), null);
  assert.equal(await beginRequest(api('unrelated'), configured, admit(event(), 'issue_comment', configured)!, request.policy, request.runUrl), null);
});

test('a different publishing credential stops all GitHub writes', async () => {
  for (const response of [new Response('private response', { status: 401 }), Response.json({ ...bot, id: 99 }), Response.json({ ...bot, login: 'tofarev-bot' })]) {
    const api = new GitHub('private token', (async (url: string, init: RequestInit) => {
      assert.equal(init.method, 'GET');
      if (url.endsWith('/user')) return response;
      if (url.endsWith('/issues/comments/7')) return Response.json({ ...event().comment, issue_url: 'https://api.github.com/repos/srl-labs/containerlab/issues/42' });
      assert.match(url, /\/issues\/42\/comments\?/);
      return Response.json([]);
    }) as typeof fetch);
    await assert.rejects(beginRequest(api, configured, admit(event(), 'issue_comment', configured)!, request.policy, request.runUrl),
      /^(?:Error: GitHub publishing account mismatch|Error: GitHub API request failed \(HTTP 401\))$/);
  }
});

test('help publishes model choices once without resolving a PR or preparing source', async () => {
  const e = event(); e.comment.body = '@tofarev help';
  let response: { id: number; body: string; user: typeof bot } | undefined;
  const api = new GitHub('secret', (async (url: string, init: RequestInit) => {
    assert.doesNotMatch(url, /\/pulls\//);
    if (url.endsWith('/user')) return Response.json(bot);
    if (url.endsWith('/issues/comments/7')) return Response.json({ ...e.comment, issue_url: 'https://api.github.com/repos/srl-labs/containerlab/issues/42' });
    if (init.method === 'POST') {
      assert.equal(response, undefined);
      response = { id: 8, user: bot, body: JSON.parse(String(init.body)).body };
      return Response.json(response);
    }
    return Response.json(response ? [response] : []);
  }) as typeof fetch);
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(await prepare(e, 'issue_comment', configured, api, '/unused', request.runUrl), null);
  }
  assert.match(response!.body, /`@tofarev review \[model=<selector>\]`/);
  assert.match(response!.body, /`glm` → `zai-org\/GLM-5.4`/);
  assert.match(response!.body, /`glm-5.3-flash` → `zai-org\/GLM-5.3-Flash`/);
});
