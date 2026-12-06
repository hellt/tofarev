import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { writeFile, readFile, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { cases, evaluationSource } from '../src/evaluation.js';
import { MODEL } from '../src/config.js';
import { REVIEW_MODEL, REVIEW_SUMMARY } from './fake-inference.js';

const run = promisify(execFile);
function cli(args: string[], extra: NodeJS.ProcessEnv = {}) {
  return run(process.execPath, ['--import', './dist/test/cli-inference.js', 'dist/src/cli.js', ...args], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, TOFAREV_API_KEY: 'container-test-key', ...extra },
  });
}

test('production container runs non-root with read-only source/root and no publisher credentials', async () => {
  assert.equal(process.getuid!(), 1000);
  assert.equal(process.env.TOFAREV_GITHUB_TOKEN, undefined);
  assert.equal(process.env.TOFAREV_APP_PRIVATE_KEY, undefined);
  assert.equal(process.env.TOFAREV_BOT_TOKEN, undefined);
  assert.ok(await readFile('/source/containerlab-review.md', 'utf8'));
  await assert.rejects(writeFile('/source/SHOULD_NOT_EXIST', 'bad'));
  await assert.rejects(writeFile('/app/SHOULD_NOT_EXIST', 'bad'));
});

test('container CLI review and digest produce the workflow artifacts', { timeout: 60_000 }, async () => {
  const source = await evaluationSource(cases.at(-1)!);
  const work = await mkdtemp(path.join(os.tmpdir(), 'tofarev-container-'));
  try {
    const reviewed = await cli(['review', source], { TOFAREV_PROGRESS_DIR: work });
    const result = JSON.parse(reviewed.stdout);
    assert.equal(result.failed, false);
    assert.equal(result.result.coverage.complete, true);
    assert.equal(result.model, REVIEW_MODEL);
    assert.equal(result.result.summary, REVIEW_SUMMARY);
    assert.equal(JSON.parse(await readFile(path.join(work, 'progress.json'), 'utf8')).failed, false);

    const prompt = path.join(work, 'prompt.md');
    await writeFile(prompt, 'Write a conference digest.\n\n<!--\nregistry_key: fixture\n-->\n\n' +
      '============================ PROGRAM TEXT ============================\n\n' +
      '### Talk number 1: lossless fabric study\nAn abstract about datacenter fabrics.\n');
    const digest = await cli(['digest', prompt]);
    const input = path.join(work, 'digest-out.json');
    await writeFile(input, digest.stdout);
    const directory = path.join(work, 'artifact');
    await cli(['digest-files', input, directory]);
    assert.equal(JSON.parse(await readFile(path.join(directory, 'result.json'), 'utf8')).failed, false);
    assert.match(await readFile(path.join(directory, 'digest.md'), 'utf8'), /written_by: ToFaRev \(zai-org\/GLM-5\.3-Flash\)/);
  } finally { await Promise.all([source, work].map(dir => rm(dir, { recursive: true, force: true }))); }
});

test('live commands require opt-in and the probe requires a completed source tool', { timeout: 60_000 }, async () => {
  for (const command of ['probe', 'evaluate']) {
    await assert.rejects(cli([command]), { code: 1 });
  }
  await assert.rejects(cli(['probe'], { TOFAREV_LIVE: '1', TOFAREV_TEST_TOOL: 'deny' }), { code: 1 });
  const completed = await cli(['probe'], { TOFAREV_LIVE: '1' });
  assert.deepEqual(JSON.parse(completed.stdout), { model: MODEL, modelAccess: true, toolCalling: true, structuredResult: true });
});
