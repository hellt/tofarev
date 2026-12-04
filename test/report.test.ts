import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderInlineFinding, renderReport, renderSessionReview, formatInlineCode, prose, diagram, sourceLink } from '../src/report.js';
import { diffAnchor } from '../src/inline-review.js';
import { ResultSchema, validateLocations, type Finding, type Manifest } from '../src/types.js';
import { FOOTER } from '../src/requests.js';

export const r = { version: 1 as const, key: '290960521:7', repository: 'srl-labs/containerlab', repositoryId: 290960521, pr: 42, triggerId: 7,
  head: 'a'.repeat(40), base: 'b'.repeat(40), mergeBase: 'c'.repeat(40), policy: 'd'.repeat(64), runUrl: 'https://github.com/srl-labs/containerlab/actions/runs/1', state: 'running' as const };
export const finding: Finding = { priority: 'P2', title: 'Repeated runtime query per node', location: { revision: 'head', path: 'nodes/é space.go', start: 2, end: 3 },
  problem: 'The loop repeats the same runtime query.', trigger: 'Deploy a topology with many nodes.', impact: 'Startup incurs an extra runtime round trip per node.', suggestion: 'Fetch once before iterating.' };
export const manifest: Manifest = { version: 1, head: r.head, base: r.base, mergeBase: r.mergeBase, changed: [], incomplete: false, notes: [],
  files: [{ revision: 'head', path: finding.location.path, lines: 5, bytes: 100 }, { revision: 'base', path: 'removed.go', lines: 3, bytes: 30 }] };

test('only changed lines in complete patches can anchor inline review comments', () => {
  const files = [
    { filename: 'é new.go', previous_filename: 'old.go', status: 'renamed', patch: '@@ -1,3 +1,3 @@\n same\n-old\n+new\n end' },
    { filename: 'removed.go', status: 'removed', patch: '@@ -1 +0,0 @@\n-gone' },
    { filename: 'added.go', status: 'added', patch: '@@ -0,0 +1 @@\n+new\n\\ No newline at end of file' },
    { filename: 'truncated.go', status: 'added', patch: '@@ -0,0 +1,2 @@\n+incomplete' },
    { filename: 'missing.go', status: 'modified' },
  ];
  assert.deepEqual(diffAnchor({ revision: 'head', path: 'é new.go', start: 1, end: 3 }, files), { path: 'é new.go', side: 'RIGHT', line: 2 });
  assert.deepEqual(diffAnchor({ revision: 'base', path: 'old.go', start: 2, end: 2 }, files), { path: 'é new.go', side: 'LEFT', line: 2 });
  assert.deepEqual(diffAnchor({ revision: 'base', path: 'removed.go', start: 1, end: 1 }, files), { path: 'removed.go', side: 'LEFT', line: 1 });
  assert.deepEqual(diffAnchor({ revision: 'head', path: 'added.go', start: 1, end: 1 }, files), { path: 'added.go', side: 'RIGHT', line: 1 });
  for (const name of ['é new.go', 'old.go', 'missing.go', 'truncated.go', 'removed.go']) {
    assert.equal(diffAnchor({ revision: 'head', path: name, start: 1, end: 1 }, files), undefined, name);
  }
});

test('inline formatting preserves severity and evidence while escaping model text', () => {
  const inline = renderInlineFinding(r, { ...finding, problem: '@hellt <script> [link](https://evil.example)' });
  assert.match(inline, /\*\*P2 - Repeated runtime query per node\*\*/);
  for (const label of ['Problem', 'Trigger', 'Impact', 'Suggested correction']) assert.ok(inline.includes(`**${label}:**`));
  assert.ok(inline.includes('&#64;hellt') && !inline.includes('<script>') && !inline.includes('](https://evil'));
  assert.match(inline, /\/blob\/a{40}\/nodes\/%C3%A9%20space.go#L2-L3/);
});
test('review conditions preserve failure reasons ahead of a large snapshot warning list', () => {
  const warnings = Array.from({ length: 100 }, (_, i) => `Skipped unrelated image ${i}`);
  const { body, request } = renderReport(r, null, { ...manifest, notes: warnings }, { notes: ['Inference request byte limit exceeded.'] });
  assert.equal(request.state, 'failed');
  assert.ok(body.indexOf('<summary>review conditions</summary>') < body.indexOf('Inference request byte limit exceeded.'));
  assert.match(body, /\*\*Review could not be completed/);
  assert.ok(body.indexOf('Inference request byte limit exceeded.') < body.indexOf(warnings[0]!));
  assert.match(body, /93 additional coverage limitations/);
});
test('finding schema and immutable links reject invalid locations and metadata injection', () => {
  const result = ResultSchema.parse({ version: 1, findings: [finding], coverage: { complete: true, notes: [] } });
  assert.match(sourceLink(r, finding), /blob\/a{40}\/nodes\/%C3%A9%20space.go#L2-L3/);
  const deleted: Finding = { ...finding, location: { revision: 'base', path: 'removed.go', start: 1, end: 2 } };
  assert.match(sourceLink(r, deleted), /blob\/c{40}\/removed.go/);
  for (const patch of [{ priority: 'P7' }, { repository: 'attacker/repo' }, { location: { ...finding.location, path: '../secret' } }]) {
    assert.equal(ResultSchema.safeParse({ ...result, findings: [{ ...finding, ...patch }] }).success, false);
  }
  const invalid = validateLocations({ ...result, findings: [{ ...finding, location: { ...finding.location, end: 999 } }] }, manifest);
  assert.equal(invalid.findings.length, 0); assert.equal(invalid.coverage.complete, false);
});
test('table and details match, sort P0 to P4, and always include footer', () => {
  const findings = ['P4', 'P2', 'P0', 'P3', 'P1'].map(priority => ({ ...finding, priority }));
  const result = ResultSchema.parse({ version: 1, findings, coverage: { complete: true, notes: [] } });
  const { body } = renderReport(r, result, manifest);
  assert.ok(body.indexOf('| **P0') < body.indexOf('| **P1'));
  assert.equal((body.match(/<details>/g) ?? []).length, 6);
  assert.equal((body.match(/<summary>P\d - Repeated/g) ?? []).length, 5);
  assert.ok(!body.includes('<details open'));
  assert.ok(body.indexOf('| **P4') < body.indexOf('## Detailed findings:'));
  assert.ok(body.indexOf('## Detailed findings:') < body.indexOf('<summary>P0'));
  assert.ok(body.indexOf('<summary>P4') < body.indexOf('<summary>review conditions</summary>'));
  assert.ok(body.indexOf('<summary>review conditions</summary>') < body.indexOf('Source inspection only'));
  assert.ok(body.endsWith(FOOTER));
  const empty = renderReport(r, { ...result, findings: [] }, manifest).body;
  assert.match(empty, /No actionable findings/); assert.ok(!empty.includes('| Finding |'));
  assert.ok(!empty.includes('## Detailed findings:'));
  for (const variant of [renderReport(r, null, manifest), renderReport(r, result, { ...manifest, incomplete: true }),
    renderReport(r, result, manifest, { currentHead: 'e'.repeat(40) })]) assert.ok(variant.body.endsWith(FOOTER));
});
test('a session export link preserves collapsed finding details and file links', () => {
  const result = ResultSchema.parse({ version: 1, findings: [finding], coverage: { complete: true, notes: [] } });
  const shared = renderReport(r, result, manifest, { sessionUrl: 'https://opncd.ai/share/test1234', sharingEnabled: true });
  assert.match(shared.body, /\| \*\*P2 - Repeated/); assert.match(shared.body, /blob\/a{40}/);
  assert.match(shared.body, /\[Session log\]\(https:\/\/opncd.ai\/share\/test1234\)/);
  assert.ok(shared.body.indexOf('[Session log]') < shared.body.indexOf('[Workflow run]'));
  assert.equal((shared.body.match(/<details>/g) ?? []).length, 2);
  assert.ok(shared.body.includes('<summary>P2 - Repeated runtime query per node</summary>'));
  assert.ok(!shared.body.includes('<details open'));
  for (const field of ['problem', 'trigger', 'impact', 'suggestion'] as const) assert.ok(shared.body.includes(finding[field]));
  assert.ok(shared.body.endsWith(FOOTER));
  assert.equal(shared.request.state, 'completed');
  const fallback = renderReport(r, result, manifest, { sharingEnabled: true });
  assert.match(fallback.body, /<details>/); assert.match(fallback.body, /session link unavailable/);
  assert.equal(fallback.request.state, 'completed');
  assert.throws(() => renderReport(r, result, manifest, { sessionUrl: 'https://evil.example/steal' }));
});
test('renderer escapes arbitrary markup and truncates complete findings by byte budget', () => {
  const result = ResultSchema.parse({ version: 1, findings: Array.from({ length: 20 }, () => ({ ...finding,
    title: '</summary> | @hellt [link](https://evil.example)', problem: 'é'.repeat(5000) })), coverage: { complete: true, notes: [] } });
  const { body, request } = renderReport(r, result, manifest, { maxBytes: 12000 });
  assert.ok(Buffer.byteLength(body) <= 12000); assert.equal(request.state, 'partial'); assert.match(body, /findings omitted/);
  assert.equal((body.match(/<details>/g) ?? []).length, (body.match(/<\/details>/g) ?? []).length);
  assert.ok(!body.includes('@hellt')); assert.ok(!body.includes('](https://evil'));
  assert.ok(body.endsWith(FOOTER));
});
test('restricted Mermaid grammar supports useful diagrams and rejects executable/invalid forms', () => {
  assert.ok(diagram('flowchart TD\nA["Node loop"]\nB["Runtime query"]\nA --> B'));
  assert.ok(diagram('sequenceDiagram\nparticipant A as CLI\nparticipant B as Runtime\nA->>B: Query'));
  for (const value of ['flowchart TD\nclick A "https://evil"', 'flowchart TD\nA["<script>"]', '%%{init:{}}%%\nflowchart TD',
    'flowchart TD\nA --> Missing', 'sequenceDiagram\nparticipant A\nA->>B: Hi']) assert.equal(diagram(value), null);
});

test('hostile fields stay literal, reserved Mermaid words are rejected and metadata respects small byte budgets', () => {
  const hostile = '<script> @hellt | ```mermaid [evil](https://evil.example)';
  const result = ResultSchema.parse({ version: 1, findings: [{ ...finding, title: hostile, problem: hostile, suggestion: hostile }], coverage: { complete: true, notes: [] } });
  const normal = renderReport(r, result, manifest).body;
  assert.match(normal, /&#60;script&#62;/); assert.match(normal, /&#64;hellt/); assert.match(normal, /&#96;&#96;&#96;/);
  assert.ok(!normal.includes('](https://evil')); assert.equal((normal.match(/<details>/g) ?? []).length, 2);
  assert.equal(diagram('flowchart TD\nend["End"]\nA["A"]\nA --> end'), null);
  const limited = renderReport(r, result, manifest, { maxBytes: 4000, notes: Array.from({ length: 10 }, (_, i) => `${i}${'&'.repeat(2000)}`) });
  assert.ok(Buffer.byteLength(limited.body) <= 4000); assert.ok(limited.body.endsWith(FOOTER)); assert.match(limited.body, /additional coverage limitations/);
});

test('inline code stays safe, coverage sentences remain complete, and native report uses immutable links', () => {
  const note = 'A complete sentence with `NodeConfig.Components` and ' + 'continued analysis '.repeat(30) + 'its final words.';
  const result = ResultSchema.parse({ version: 1, findings: [{ ...finding, title: 'Check `ComputeDiff`', problem: 'Read `cfg.KindConfig` before comparing.' }], coverage: { complete: false, notes: [note] } });
  const body = renderReport(r, result, manifest).body;
  assert.match(body, /<code>ComputeDiff<\/code>/);
  assert.match(body, /<code>NodeConfig&#46;Components<\/code>|<code>NodeConfig.Components<\/code>/);
  assert.ok(body.includes('its final words.'));
  assert.equal(prose('`<script>@hellt | x`'), '<code>&#60;script&#62;&#64;hellt &#124; x</code>');
  assert.ok(!prose('```<script>```').includes('<script>'));
  result.findings[0]!.suggestion = 'See `removed.go:1-2` and `base/removed.go:1-2`.';
  const session = renderSessionReview(r, result, manifest);
  assert.match(session, /Check `ComputeDiff`/);
  assert.match(session, /Read `cfg.KindConfig` before comparing/);
  assert.match(session, /#L2-L3/);
  assert.match(session, /Suggested correction/);
  assert.match(session, /\[`base\/removed.go:1-2`\]\(https:\/\/github.com\/srl-labs\/containerlab\/blob\/c{40}\/removed.go#L1-L2\)/);
  assert.ok(session.includes('`removed.go:1-2`'));
  assert.ok(!session.includes('/blob/' + r.head + '/removed.go'));
  assert.ok(session.includes('its final words.'));
});

test('code references remain consistent when the model omits title and coverage formatting', () => {
  const result = ResultSchema.parse({ version: 1, findings: [{ ...finding, title: 'Check ComputeDiff and component-config', problem: 'Compare `component-config` in cfg.KindConfig.' }], coverage: { complete: true, notes: ['ComputeDiff compares cfg.KindConfig; GitHub hosts the review.'] } });
  const formatted = formatInlineCode(result);
  assert.equal(formatted.findings[0]!.title, 'Check `ComputeDiff` and `component-config`');
  assert.equal(formatted.findings[0]!.problem, 'Compare `component-config` in `cfg.KindConfig`.');
  assert.equal(formatted.coverage.notes[0], '`ComputeDiff` compares `cfg.KindConfig`; GitHub hosts the review.');
  assert.deepEqual(formatInlineCode(formatted), formatted);
  assert.equal(result.findings[0]!.title, 'Check ComputeDiff and component-config');
  assert.deepEqual(formatted.findings[0]!.location, finding.location);
});

test('session links resolve unique filenames and reject ambiguous or out-of-range references', () => {
  const file = { revision: 'head' as const, path: 'tests/config.clab.yml', lines: 5, bytes: 100 };
  const result = ResultSchema.parse({ version: 1, findings: [{ ...finding, suggestion: 'See `config.clab.yml:2-3` and `config.clab.yml:999`.' }], coverage: { complete: true, notes: [] } });
  const link = 'https://github.com/srl-labs/containerlab/blob/' + r.head + '/tests/config.clab.yml#L2-L3';
  const body = renderSessionReview(r, result, { ...manifest, files: [...manifest.files, file] });
  assert.ok(body.includes(link)); assert.ok(!body.includes('#L999'));
  const ambiguous = renderSessionReview(r, result, { ...manifest, files: [...manifest.files, file, { ...file, path: 'other/config.clab.yml' }] });
  assert.ok(!ambiguous.includes(link));
});

test('reports name the model, and a model that cannot be resolved is explained above the fold', () => {
  const result = { version: 1 as const, findings: [finding], coverage: { complete: true, notes: [] } };
  const done = renderReport(r, result, manifest, { model: 'zai-org/GLM-5.3' }).body;
  assert.match(done, /Reviewed \[a{12}\]\(https:\/\/github\.com\/srl-labs\/containerlab\/commit\/a{40}\) with `zai-org\/GLM-5\.3` · /);
  const failed = renderReport(r, null, manifest, { modelError: 'Model `glm 9` matches no Kimi, GLM or DeepSeek model with tool calling on Token Factory. Available: `zai-org/GLM-5.3`.' }).body;
  const banner = failed.indexOf('This is not a clean review.'), reason = failed.indexOf('Model <code>glm 9</code> matches no');
  assert.ok(banner > 0 && reason > banner && reason < failed.indexOf('<details>'), failed);
  assert.throws(() => renderReport(r, result, manifest, { model: 'evil` [x](y)' }));
});

test('the final report footer adds the model, greyed, and its vendor mark; status comments keep the plain footer', async () => {
  const { footer, subtle, FOOTER, MODEL_ASSETS, VENDOR_NAMES, statusBody } = await import('../src/requests.js');
  assert.equal(footer(), FOOTER);
  assert.ok(footer('zai-org/GLM-5.3').startsWith(FOOTER));
  assert.ok(footer('zai-org/GLM-5.3').endsWith(` &nbsp;·&nbsp; <img src="${MODEL_ASSETS}/zai-org.svg" alt="Z.ai" title="Z.ai" height="20" align="absmiddle"> $\`\\color{gray}\\textsf{GLM-5.3}\`$`));
  assert.match(footer('moonshotai/Kimi-K3'), /moonshotai\.svg" alt="Moonshot AI".*> \$`\\color\{gray\}\\textsf\{Kimi-K3\}`\$$/);
  assert.match(footer('deepseek-ai/DeepSeek-V4.1-Flash-1017'), /deepseek-ai\.svg" alt="DeepSeek".*\\textsf\{DeepSeek-V4\.1-Flash-1017\}`\$$/);
  assert.ok(footer('nvidia/Nemotron-3-Ultra').endsWith('&nbsp;·&nbsp; $`\\color{gray}\\textsf{Nemotron-3-Ultra}`$'), 'unknown vendors get the name only');
  // GitHub Markdown keeps a $`...`$ span verbatim, so TeX's own `_` escape survives to the math renderer.
  assert.equal(subtle('Qwen3_5-Coder'), '$`\\color{gray}\\textsf{Qwen3\\_5-Coder}`$');
  assert.throws(() => footer('evil"><script>'));
  const result = { version: 1 as const, findings: [finding], coverage: { complete: true, notes: [] } };
  assert.ok(renderReport(r, result, manifest, { model: 'zai-org/GLM-5.3' }).body.endsWith(footer('zai-org/GLM-5.3')));
  assert.ok(renderReport(r, result, manifest).body.endsWith(`---\n${FOOTER}`));
  assert.ok(statusBody(r, 'Review queued.').endsWith(FOOTER));
  // The pinned asset commit must contain every vendor mark the footer can show.
  const sha = MODEL_ASSETS.match(/tofarev\/([0-9a-f]{40})\/assets\/models$/)![1];
  const { execFileSync } = await import('node:child_process');
  for (const vendor of Object.keys(VENDOR_NAMES)) {
    const svg = execFileSync('git', ['show', `${sha}:assets/models/${vendor}.svg`], { encoding: 'utf8' });
    assert.match(svg, /^<svg [^>]*viewBox="0 0 36 36"/, vendor);
  }
});
