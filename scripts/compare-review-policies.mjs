import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiKey, config, MODEL } from '../dist/src/config.js';
import { review } from '../dist/src/review.js';
import { policyHash } from '../dist/src/review-policy.js';
import { fetchSource, snapshot } from '../dist/src/source.js';

const repository = 'srl-labs/containerlab';
const base = 'a42374f8a602ef47b129c26af11a1df6017bc3bb';
const inputs = [
  { label: 'before', head: 'e877272b612291f1937cfee8c4d386aa91c9d83b' },
  { label: 'after', head: 'fe07ecded9fa1bfb73fc42e30835f261afb6dba6' },
];
const lifecyclePaths = new Set([
  'core/bridges.go', 'core/topology_reconcile.go', 'links/link.go',
  'nodes/bridge/lifecycle.go', 'nodes/ovs/ovs.go',
]);

async function main() {
  if (process.env.TOFAREV_LIVE !== '1' || !process.env.TOFAREV_API_KEY?.trim()) {
    throw new Error('Set TOFAREV_LIVE=1 and provide TOFAREV_API_KEY for the paid comparison.');
  }
  const [baseline, option, ...extra] = process.argv.slice(2);
  if (!baseline || (option && option !== '--full') || extra.length) {
    throw new Error('Provide the path to the built baseline ToFaRev checkout and optionally --full.');
  }
  const full = option === '--full';
  const pinned = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).dependencies;
  const baselinePins = JSON.parse(await readFile(path.join(baseline, 'package.json'), 'utf8')).dependencies;
  for (const name of ['@earendil-works/pi-coding-agent', 'tokenfactory-pi']) {
    if (pinned[name] !== baselinePins[name]) throw new Error('Use a baseline with the same Pi and Token Factory extension pins.');
  }
  const fromBaseline = file => import(pathToFileURL(path.resolve(baseline, 'dist/src', file)).href);
  const { review: baselineReview } = await fromBaseline('review.js');
  const { policyHash: baselineHash } = await fromBaseline('review-policy.js');
  const settings = config({ model: MODEL, reasoningEffort: 'high' });
  const policies = [
    { label: 'baseline', run: baselineReview, hash: await baselineHash() },
    { label: 'candidate', run: review, hash: await policyHash() },
  ];
  const work = await mkdtemp(path.join(os.tmpdir(), 'tofarev-policy-'));
  const results = [];
  try {
    for (const input of inputs) {
      const request = { repository, pr: 3660, base, head: input.head, mergeBase: base };
      const git = path.join(work, `${input.label}-git`);
      const source = path.join(work, input.label);
      await fetchSource(git, request);
      const { changed } = await snapshot(git, source, request, settings, full ? undefined : lifecyclePaths);
      if (!full && changed.length !== lifecyclePaths.size) throw new Error('Recorded lifecycle paths are missing.');
      const runs = await Promise.allSettled(policies.map(async policy => {
        console.error(`Reviewing the ${input.label} revision with the ${policy.label} policy.`);
        const output = await policy.run(source, settings, { key: apiKey() });
        return { input: input.label, head: input.head, base, paths: changed.map(file => file.path),
          policy: policy.label, policyHash: policy.hash, ...output };
      }));
      for (const run of runs) {
        if (run.status === 'rejected') throw run.reason;
        results.push(run.value);
      }
    }
  } finally { await rm(work, { recursive: true, force: true }); }
  console.log(JSON.stringify({ model: MODEL, reasoningEffort: settings.reasoningEffort,
    scope: full ? 'full' : 'bridge lifecycle', results }, null, 2));
  if (results.some(result => result.failed || result.model !== MODEL)) process.exitCode = 1;
}

main().catch(error => {
  // Avoid printing errors from Git, inference, or credential-bearing environments.
  const message = error instanceof Error ? error.message : '';
  console.error(/^(Set TOFAREV_LIVE|Provide the path|Use a baseline|Recorded lifecycle paths)/.test(message)
    ? message : 'Policy comparison failed. Check the baseline build, recorded source access, and Token Factory access.');
  process.exitCode = 1;
});
