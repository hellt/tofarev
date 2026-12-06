import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fixture } from './source.test.js';
import { bot, event, request } from './requests.test.js';
import { catalog, REVIEW_MODEL, sse } from './fake-inference.js';
import { config } from '../src/config.js';
import { GitHub } from '../src/github.js';
import { git } from '../src/source.js';
import { prepare, progress, publish, readPrepared } from '../src/pipeline.js';
import { review } from '../src/review.js';
import { statusBody } from '../src/requests.js';
import type { Manifest, ReviewOutput } from '../src/types.js';

test('offline end-to-end: admission, immutable snapshot, Pi/model, validation, trusted publication and recovery', { timeout: 60_000 }, async () => {
  const f = await fixture(); const work = await mkdtemp(path.join(os.tmpdir(), 'tofarev-e2e-'));
  let comment: any = null, calls = 0, posts = 0, rejectPublication = false, moved = false;
  const e = event();
  e.comment.body = '@tofarev review';
  const publisher = config({ botUserId: bot.id });
  const api = new GitHub('publisher-secret', (async (url, init) => {
    calls++; const u = String(url), method = init?.method;
    if (u.endsWith('/user')) return Response.json(bot);
    if (u.endsWith('/issues/comments/7')) return Response.json({ ...e.comment, issue_url: 'https://api.github.com/repos/srl-labs/containerlab/issues/42' });
    if (u.includes('/pulls/')) return Response.json({ state: 'open', head: { sha: moved ? 'f'.repeat(40) : f.request.head }, base: { sha: f.request.base } });
    if (method === 'POST') { posts++; comment = { id: 8, user: bot, ...JSON.parse(String(init?.body)) }; return Response.json(comment); }
    if (method === 'PATCH') { if (rejectPublication) return new Response('publisher-secret', { status: 403 }); comment.body = JSON.parse(String(init?.body)).body; return Response.json(comment); }
    if (u.endsWith('/issues/comments/8')) return Response.json(comment);
    return Response.json(comment ? [comment] : []);
  }) as typeof fetch, async () => {});
  try {
    git(f.dir, ['update-ref', 'refs/pull/42/head', f.request.head!]);
    assert.equal(await prepare(event('intruder'), 'issue_comment', publisher, api, work, f.request.runUrl), null); assert.equal(calls, 0);
    const p = await prepare(e, 'issue_comment', publisher, api, work, f.request.runUrl, `file://${f.dir}/.git`);
    assert.ok(p?.ready); assert.equal(p.manifest?.incomplete, true); // unsupported changed files disclosed
    assert.equal(p.request.model, undefined);
    assert.equal(p.request.modelId, REVIEW_MODEL);
    const session = { url: 'https://hellt.github.io/tofarev/sessions/290960521/123-1/' };
    assert.equal((await progress(p, session, config({ ...publisher, shareSessions: true }), api)).skipped, false);
    assert.ok(comment.body.indexOf('[Session log]') < comment.body.indexOf('[Workflow run]'));
    await assert.rejects(progress(p, { url: 'https://attacker.example/session' }, config({ ...publisher, shareSessions: true }), api));
    let modelCalls = 0;
    const out = await review(path.join(work, 'source'), config({ limits: { durationMs: 30_000 } }), {
      catalog, key: 'inference-secret', modelId: p.request.modelId, transport: async (_url, init) => {
        assert.equal(JSON.parse(String(init?.body)).model, REVIEW_MODEL);
        modelCalls++;
        return sse({ role: 'assistant', content: JSON.stringify({ version: 1, findings: [{ priority: 'P4', title: 'Fixture finding', location: { revision: 'head', path: 'new.go', start: 1, end: 1 }, problem: 'fixture evidence', trigger: 'fixture trigger', impact: 'fixture cost', suggestion: 'fixture fix' }], coverage: { complete: true, notes: [] } }) });
      },
    });
    assert.equal(modelCalls, 1); assert.ok(out.result);
    assert.equal(out.model, REVIEW_MODEL);
    moved = true;
    rejectPublication = true;
    await assert.rejects(publish(p, out, publisher, api), e => e instanceof Error && !e.message.includes('publisher-secret'));
    rejectPublication = false;
    const trusted = await readPrepared(work, out);
    assert.deepEqual(trusted.manifest?.files.map(file => file.path), ['new.go']);
    assert.equal((await publish(trusted, out, publisher, api)).state, 'partial');
    assert.match(comment.body, /Newer commits/); assert.match(comment.body, /<details>/); assert.match(comment.body, /Powered by/);
    assert.ok(comment.body.includes(`/blob/${f.request.head}/new.go#L1-L1`));
    assert.equal(await prepare(e, 'issue_comment', publisher, api, work, f.request.runUrl, `file://${f.dir}/.git`), null); assert.equal(posts, 1);
    assert.equal((await publish(p, out, publisher, api)).skipped, true);
    assert.equal((await progress(p, session, config({ ...publisher, shareSessions: true }), api)).skipped, true);
    // Restore the trusted running marker to test malformed/missing untrusted results.
    const { statusBody } = await import('../src/requests.js');
    comment.body = statusBody(p.request, 'Running');
    assert.equal((await publish(p, { ...out, repository: 'attacker/repo' }, publisher, api)).state, 'failed');
    assert.match(comment.body, /not a clean review/);
    comment.body = statusBody(p.request, 'Running');
    assert.equal((await publish(p, null, publisher, api)).state, 'failed');
    comment.body = statusBody(p.request, 'Running');
    const providerFailure = await review(path.join(work, 'source'), config({ limits: { durationMs: 10_000 } }), { catalog, key: 'bad-key', transport: (async () => new Response('private provider details', { status: 401 })) as typeof fetch });
    assert.equal(providerFailure.failed, true);
    assert.equal((await publish(p, providerFailure, publisher, api, 'failure')).state, 'failed');
    assert.ok(!comment.body.includes('private provider details'));
    comment.body = statusBody(p.request, 'Running');
    assert.equal((await publish(p, out, publisher, api, 'failure')).state, 'partial');
    assert.match(comment.body, /Reviewer job did not complete successfully/);
    // The final artifact can lose its share URL after a sync outage or crash.
    comment.body = statusBody(p.request, 'Running', session.url);
    assert.equal((await publish(p, out, config({ ...publisher, shareSessions: true }), api)).state, 'partial');
    assert.ok(comment.body.includes(session.url));
    assert.match(comment.body, /Final report synchronization could not be confirmed/);
    assert.match(comment.body, /<details>/);
    assert.ok(!comment.body.includes('session link unavailable'));
    comment.body = statusBody(p.request, 'Running', session.url);
    assert.equal((await publish(p, null, config({ ...publisher, shareSessions: true }), api)).state, 'failed');
    assert.ok(comment.body.includes(session.url));
    // A sharing outage does not make complete source coverage partial.
    comment.body = statusBody(p.request, 'Running', session.url);
    const complete = { ...p, manifest: { ...p.manifest!, incomplete: false } };
    out.result!.coverage.complete = true;
    assert.equal((await publish(complete, out, config({ ...publisher, shareSessions: true }), api)).state, 'completed');
    assert.ok(comment.body.includes(session.url));
    comment.body = statusBody(p.request, 'Running', session.url);
    assert.equal((await publish(complete, { ...out, sessionUrl: session.url, sessionSyncPending: true }, config({ ...publisher, shareSessions: true }), api)).state, 'completed');
    assert.ok(comment.body.includes(session.url));
    const tampered = { ...p, request: { ...p.request, repository: 'attacker/repo' } };
    await assert.rejects(publish(tampered, out, publisher, api), /mismatch/);
  } finally { await rm(f.dir, { recursive: true, force: true }); await rm(work, { recursive: true, force: true }); }
});

test('inline publication is revision-bound and retries reuse the recorded GitHub review', async () => {
  const c = config({ botUserId: bot.id });
  const manifest: Manifest = { version: 1, head: request.head!, base: request.base!, mergeBase: request.mergeBase!,
    files: [{ revision: 'head', path: 'new.go', lines: 3, bytes: 30 }], changed: [], incomplete: false, notes: [] };
  const p = { request, manifest, commentId: 8, ready: true };
  const output: ReviewOutput = { failed: false, notes: [], result: { version: 1, findings: [{ priority: 'P2', title: 'Fixture regression',
    location: { revision: 'head', path: 'new.go', start: 2, end: 2 }, problem: 'Broken branch.', trigger: 'Deploy with the new setting.',
    impact: 'An allocation is lost.', suggestion: 'Restore the guard.' }], coverage: { complete: true, notes: [] } } };
  for (const scenario of ['retry', 'ambiguous', 'rejected', 'uncertain', 'moved', 'missing-patch'] as const) {
    let comment = statusBody(request, 'Reviewing.');
    let review: any;
    let posts = 0, pulls = 0;
    let failFinalUpdate = scenario === 'retry' || scenario === 'uncertain';
    const api = new GitHub('fake-token', (async (input, init) => {
      const { pathname } = new URL(String(input));
      if (pathname === '/user') return Response.json(bot);
      if (pathname.endsWith('/pulls/42')) {
        const base = ++pulls > 1 && scenario === 'moved' ? 'f'.repeat(40) : request.base;
        return Response.json({ state: 'open', head: { sha: request.head }, base: { sha: base } });
      }
      if (pathname.endsWith('/files')) return Response.json([{ filename: 'new.go', status: 'modified',
        ...(scenario === 'missing-patch' ? {} : { patch: '@@ -1 +1,2 @@\n package core\n+func updated() {}' }) }]);
      if (pathname.endsWith('/reviews')) {
        if (init?.method !== 'POST') return Response.json(review ? [review] : [{ id: 21, user: { ...bot, id: 99 },
          state: 'COMMENTED', commit_id: request.head, body: `<!-- tofarev:review:${request.key}:${request.head} -->\nForged duplicate.` }]);
        posts++;
        const payload = JSON.parse(String(init.body));
        assert.equal(payload.event, 'COMMENT');
        assert.equal(payload.commit_id, request.head);
        assert.equal(payload.comments.length, 1);
        assert.deepEqual({ ...payload.comments[0], body: undefined }, { path: 'new.go', line: 2, side: 'RIGHT', body: undefined });
        assert.match(payload.comments[0].body, /P2 - Fixture regression/);
        assert.match(payload.body, /#issuecomment-8/);
        if (scenario === 'rejected') return new Response('untrusted diagnostics', { status: 422 });
        if (scenario === 'uncertain') throw new Error('lost review response');
        review = { id: 22, user: bot, body: payload.body, state: 'COMMENTED', commit_id: request.head };
        if (scenario === 'ambiguous') throw new Error('lost review response');
        return Response.json(review);
      }
      if (pathname.endsWith('/issues/comments/8')) {
        if (init?.method === 'PATCH') {
          const next: string = JSON.parse(String(init.body)).body;
          if (failFinalUpdate && next.includes('review — completed')) return new Response('', { status: 403 });
          comment = next;
        }
        return Response.json({ id: 8, user: bot, body: comment });
      }
      throw new Error('Unexpected GitHub request');
    }) as typeof fetch, async () => {});

    if (failFinalUpdate) {
      await assert.rejects(publish(p, output, c, api), /403/);
      failFinalUpdate = false;
    }
    assert.equal((await publish(p, output, c, api)).state, 'completed', scenario);
    assert.match(comment, /Fixture regression/);
    assert.match(comment, /\/blob\/a{40}\/new.go#L2-L2/);
    assert.doesNotMatch(comment, /untrusted diagnostics|pullrequestreview-21/);
    if (scenario === 'uncertain' || scenario === 'rejected') assert.match(comment, /Inline review publication could not be confirmed/);
    if (scenario === 'retry' || scenario === 'ambiguous') assert.match(comment, /\[Inline review\].*#pullrequestreview-22/);
    if (scenario === 'moved') assert.match(comment, /target branch moved/);
    const expectedPosts = scenario === 'moved' || scenario === 'missing-patch' ? 0 : 1;
    assert.equal(posts, expectedPosts, scenario);
    assert.equal((await publish(p, output, c, api)).skipped, true);
    assert.equal(posts, expectedPosts, scenario);
  }
});
