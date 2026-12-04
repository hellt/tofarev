import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm, access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import os from 'node:os';
import { parse } from 'yaml';
import { consumerWorkflow } from '../src/consumer.js';
import { exampleReport } from '../src/preview.js';
import { config } from '../src/config.js';

test('workflow pins dependencies and confines credentials to their jobs and steps', async () => {
  const workflow = parse(await readFile('.github/workflows/review.yml', 'utf8'));
  assert.deepEqual(Object.keys(workflow.jobs), ['prepare', 'review', 'progress', 'publish']);
  assert.equal(workflow.concurrency['cancel-in-progress'], false);
  for (const [name, job] of Object.entries(workflow.jobs) as [string, any][]) {
    for (const step of job.steps) {
      if (step.uses) assert.match(step.uses, /@[a-f0-9]{40}$/);
      if (step.uses?.startsWith('actions/checkout')) assert.equal(step.with['persist-credentials'], false);
    }
    const json = JSON.stringify(job);
    assert.equal(json.includes('secrets.TOFAREV_API_KEY'), name === 'review');
    assert.equal(json.includes('secrets.TOFAREV_BOT_TOKEN'), name !== 'review');
    for (const step of job.steps.filter((step: any) => JSON.stringify(step).includes('secrets.TOFAREV_BOT_TOKEN'))) {
      assert.match(step.run, /node dist\/src\/cli\.js (?:prepare|progress|publish) /);
    }
    assert.ok(!json.includes('secrets: inherit'));
  }
  const review = JSON.stringify(workflow.jobs.review);
  for (const flag of ['--read-only', '--cap-drop ALL', 'no-new-privileges', 'dst=/source,readonly', '/home/node:rw']) assert.ok(review.includes(flag));
  const isolated = workflow.jobs.review.steps.find((s: any) => s.name === 'Run isolated reviewer');
  assert.ok(!JSON.stringify(isolated).includes('TOFAREV_PAGES_DEPLOY_KEY'));
  assert.ok(!JSON.stringify(isolated).includes('TOFAREV_BOT_TOKEN'));
  assert.ok(!review.includes('TOFAREV_GITHUB_TOKEN')); assert.ok(!review.includes('docker.sock'));
  assert.match(workflow.jobs.publish.if, /always\(\)/);
  assert.deepEqual(workflow.jobs.publish.needs, ['prepare', 'review', 'progress']);
  assert.equal(workflow.jobs.progress.permissions.actions, 'read');
  assert.equal(workflow.jobs.progress['continue-on-error'], true);
  const consumerText = consumerWorkflow('owner/tofarev', 'a'.repeat(40));
  assert.equal(await readFile('docs/examples/containerlab-workflow.yml', 'utf8'), consumerText);
  const consumer = parse(consumerText);
  assert.equal(consumer.permissions.actions, 'read');
  assert.deepEqual(consumer.on.issue_comment.types, ['created']);
  assert.equal(consumer.jobs.review.secrets.TOFAREV_API_KEY, '${{ secrets.TOFAREV_API_KEY }}');
  assert.equal(consumer.jobs.review.secrets.TOFAREV_BOT_TOKEN, '${{ secrets.TOFAREV_BOT_TOKEN }}');
  assert.match(consumer.jobs.review.if, /'@tofarev'.*'\/tofarev'/);
  const trusted = consumer.jobs.review.with.trusted_config.replace('${{ vars.TOFAREV_BOT_USER_ID }}', '17');
  assert.equal(config(JSON.parse(trusted)).botUserId, 17);
  for (const key of Object.keys(consumer.jobs.review.with)) assert.ok(workflow.on.workflow_call.inputs[key]);
  for (const key of Object.keys(consumer.jobs.review.secrets)) assert.ok(workflow.on.workflow_call.secrets[key]);
  assert.throws(() => consumerWorkflow('owner/tofarev', 'main'));
});
test('digest workflow pins dependencies, reads only the caller prompt and confines the inference key', async () => {
  const workflow = parse(await readFile('.github/workflows/digest.yml', 'utf8'));
  assert.deepEqual(Object.keys(workflow.jobs), ['digest']);
  assert.deepEqual(workflow.permissions, { contents: 'read' });
  assert.deepEqual(Object.keys(workflow.on.workflow_call.secrets), ['TOFAREV_API_KEY', 'TAVILY_API_KEY']);
  assert.equal(workflow.on.workflow_call.secrets.TAVILY_API_KEY.required, false);
  const steps = workflow.jobs.digest.steps as any[];
  for (const step of steps) {
    if (step.uses) assert.match(step.uses, /@[a-f0-9]{40}$/);
    if (step.uses?.startsWith('actions/checkout')) assert.equal(step.with['persist-credentials'], false);
    assert.equal(JSON.stringify(step).includes('secrets.'), step.name === 'Run isolated digest writer', step.name);
  }
  assert.ok(steps[0].name.startsWith('Validate'));
  const prompt = steps.find(s => s.name === 'Check out the caller prompt');
  assert.equal(prompt.with['sparse-checkout'], 'prompts/${{ inputs.key }}.md');
  assert.equal(prompt.with.ref, '${{ inputs.source_ref }}');
  const run = JSON.stringify(steps.find(s => s.name === 'Run isolated digest writer'));
  for (const flag of ['--read-only', '--cap-drop ALL', 'no-new-privileges', 'dst=/source,readonly', 'dst=/config.json,readonly', ' digest /source/prompt.md']) assert.ok(run.includes(flag), flag);
  assert.ok(!run.includes('docker.sock') && !run.includes('GITHUB_TOKEN'));
  assert.equal(steps.at(-1).if, 'always()');
  assert.equal(steps.at(-1).with.name, 'tofarev-digest-${{ inputs.key }}');
});
test('golden report previews match deterministic renderer', async () => {
  for (const mode of ['findings', 'empty', 'partial', 'stale', 'failed', 'shared']) {
    assert.equal(await readFile(`docs/examples/${mode}.md`, 'utf8'), exampleReport(mode) + '\n');
  }
});
test('review workflow exposes the live link before completion and preserves the container exit code', async () => {
  const workflow = parse(await readFile('.github/workflows/review.yml', 'utf8'));
  const work = await mkdtemp(path.join(os.tmpdir(), 'tofarev-background-test-'));
  try {
    await mkdir(path.join(work, '.work/source'), { recursive: true });
    await writeFile(path.join(work, 'docker'), '#!/bin/sh\necho "{}" > .work/session/snapshot.json\necho "Pi session capture ready." >&2\nsleep 3\necho "{}"\nexit 7\n', { mode: 0o755 });
    const env = { ...process.env, PATH: `${work}:${process.env.PATH}`, TRUSTED_CONFIG: '{}', GITHUB_OUTPUT: path.join(work, 'outputs') };
    const run = promisify(execFile);
    const step = (name: string) => workflow.jobs.review.steps.find((s: any) => s.name === name).run;
    await run('/bin/bash', ['-e', '-c', step('Run isolated reviewer')], { cwd: work, env });
    assert.equal((await readFile(path.join(work, 'outputs'), 'utf8')).trim(), 'session_ready=true');
    await assert.rejects(access(path.join(work, '.work/reviewer.exit')));
    await assert.rejects(run('/bin/bash', ['-e', '-c', await readFile('scripts/watch-review.sh', 'utf8')], { cwd: work, env }), (e: any) => e.code === 7 && e.stdout.includes('Pi session capture ready.'));
    assert.equal((await readFile(path.join(work, '.work/reviewer.exit'), 'utf8')).trim(), '7');
  } finally { await rm(work, { recursive: true, force: true }); }
});
test('a requested model reaches the review container only through an environment variable', async () => {
  const workflow = parse(await readFile('.github/workflows/review.yml', 'utf8'));
  assert.equal(workflow.jobs.prepare.outputs.model, '${{ steps.prepare.outputs.model }}');
  assert.equal(workflow.jobs.prepare.outputs.model_id, '${{ steps.prepare.outputs.model_id }}');
  const step = workflow.jobs.review.steps.find((s: any) => s.name === 'Run isolated reviewer');
  assert.equal(step.env.TOFAREV_MODEL, '${{ needs.prepare.outputs.model }}');
  assert.equal(step.env.TOFAREV_MODEL_ID, '${{ needs.prepare.outputs.model_id }}');
  assert.ok(step.run.includes('--env TOFAREV_MODEL '));
  assert.ok(step.run.includes('--env TOFAREV_MODEL_ID '));
  assert.ok(!step.run.includes('${{'), 'no expression is interpolated into the script');
});
