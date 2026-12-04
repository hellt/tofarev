import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { type Config, Rules } from './config.js';
import { type Changed, type Manifest, type Request, RelativePath, Sha } from './types.js';

function gitArgs(dir: string, args: string[]) {
  return ['--literal-pathspecs', '-c', 'core.hooksPath=/dev/null', '-c', 'core.attributesFile=/dev/null',
    '-c', 'diff.external=', '-C', dir, ...args];
}
const gitEnv = { PATH: process.env.PATH, LANG: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' };

export function git(dir: string, args: string[], maxBuffer = 12 * 1024 * 1024): Buffer {
  return execFileSync('git', gitArgs(dir, args), { maxBuffer, stdio: ['ignore', 'pipe', 'pipe'], env: gitEnv });
}

async function* gitOutput(dir: string, args: string[]): AsyncGenerator<Buffer> {
  const child = spawn('git', gitArgs(dir, args), { env: gitEnv, stdio: ['ignore', 'pipe', 'ignore'] });
  const result = new Promise<number | null>(resolve => {
    child.once('error', () => resolve(null));
    child.once('close', resolve);
  });
  try {
    for await (const chunk of child.stdout) yield chunk as Buffer;
    if (await result !== 0) throw new Error('Git source operation failed.');
  } finally { if (child.exitCode === null) child.kill(); }
}

async function* gitRecords(dir: string, args: string[]) {
  let pending = Buffer.alloc(0);
  for await (const chunk of gitOutput(dir, args)) {
    const data = Buffer.concat([pending, chunk]);
    let start = 0;
    for (let end = data.indexOf(0); end !== -1; end = data.indexOf(0, start)) {
      yield data.subarray(start, end).toString('utf8');
      start = end + 1;
    }
    pending = data.subarray(start);
  }
  if (pending.length) throw new Error('Incomplete Git record.');
}

async function copyText(dir: string, args: string[], target: string) {
  let bytes = 0, lines = 0, last = 0;
  let unsupported: string | undefined;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const prefix: Buffer[] = [];
  let headerBytes = 0;
  async function* text() {
    for await (const data of gitOutput(dir, args)) {
      if (headerBytes < 100) {
        prefix.push(data.subarray(0, 100 - headerBytes));
        headerBytes += prefix.at(-1)!.length;
        if (Buffer.concat(prefix).toString().startsWith('version https://git-lfs.github.com/spec/v1\n')) unsupported = 'LFS pointer';
      }
      if (data.includes(0)) unsupported = 'binary/non-UTF8 content';
      try { decoder.decode(data, { stream: true }); } catch { unsupported = 'binary/non-UTF8 content'; }
      if (unsupported) return;
      bytes += data.length;
      last = data.at(-1) ?? last;
      for (let i = data.indexOf(10); i !== -1; i = data.indexOf(10, i + 1)) lines++;
      yield data;
    }
    try { decoder.decode(); } catch { unsupported = 'binary/non-UTF8 content'; }
  }
  await pipeline(text(), createWriteStream(target, { flags: 'wx', mode: 0o444 }));
  if (unsupported) { await rm(target); return { reason: unsupported } as const; }
  return { bytes, lines: bytes === 0 || last === 10 ? lines : lines + 1 } as const;
}

export async function fetchSource(dir: string, request: Request, fixtureRemote?: string) {
  if (!request.head || !request.base) throw new Error('Missing PR revision');
  await mkdir(dir, { recursive: true }); git(dir, ['init', '--bare']);
  const url = fixtureRemote ?? `https://github.com/${request.repository}.git`;
  git(dir, ['fetch', '--no-tags', '--depth=64', url, `${request.base}:refs/tofarev/base`, `refs/pull/${request.pr}/head:refs/tofarev/head`]);
  // The ref may move between API resolution and fetch. Fetch the recorded object,
  // never silently review the newer ref. Full history is needed if the merge base is older.
  git(dir, ['fetch', '--no-tags', url, request.head]);
  git(dir, ['cat-file', '-e', `${Sha.parse(request.head)}^{commit}`]);
  git(dir, ['cat-file', '-e', `${Sha.parse(request.base)}^{commit}`]);
  try { git(dir, ['merge-base', request.base, request.head]); }
  catch { git(dir, ['fetch', '--no-tags', '--unshallow', url, request.base, request.head]); }
}
export function changedFiles(raw: Buffer): Changed[] {
  const parts = raw.toString('utf8').split('\0'); const changed: Changed[] = [];
  for (let i = 0; i < parts.length - 1;) {
    const status = parts[i++]!; const first = RelativePath.parse(parts[i++]);
    if (/^[RC]/.test(status)) changed.push({ status, oldPath: first, path: RelativePath.parse(parts[i++]) });
    else changed.push({ status, path: first });
  }
  return changed;
}
export async function snapshot(dir: string, dest: string, r: Request, _config: Config, scope?: ReadonlySet<string>): Promise<Manifest> {
  const head = Sha.parse(r.head), base = Sha.parse(r.base);
  const mergeBase = Sha.parse(git(dir, ['merge-base', base, head]).toString().trim());
  if (r.mergeBase && r.mergeBase !== mergeBase) throw new Error('Recorded comparison base changed');
  const changed: Changed[] = [];
  const records = gitRecords(dir, ['diff', '--name-status', '-z', '--find-renames', mergeBase, head]);
  for await (const status of records) {
    const first = RelativePath.parse((await records.next()).value);
    const file: Changed = /^[RC]/.test(status)
      ? { status, oldPath: first, path: RelativePath.parse((await records.next()).value) }
      : { status, path: first };
    if (!scope || scope.has(file.path) || (file.oldPath && scope.has(file.oldPath))) changed.push(file);
  }
  const manifest: Manifest = { version: 1, head, base, mergeBase, changed, files: [], notes: [], incomplete: false };
  const unsupported = new Set<string>();
  const unrelatedNotes: string[] = [];
  const important = new Set(changed.flatMap(f => [f.path, f.oldPath ?? f.path]));
  await mkdir(dest, { recursive: true });
  for (const [revision, sha] of [['head', head], ['base', mergeBase]] as const) {
    for await (const entry of gitRecords(dir, ['ls-tree', '-rz', '--long', sha])) {
      const tab = entry.indexOf('\t'), file = entry.slice(tab + 1);
      const [mode, type, oid] = entry.slice(0, tab).trim().split(/\s+/);
      let reason: string;
      if (!RelativePath.safeParse(file).success) reason = 'unsafe path';
      else if (!['100644', '100755'].includes(mode!) || type !== 'blob') reason = 'symlink or submodule';
      else {
        const target = path.join(dest, revision, file);
        await mkdir(path.dirname(target), { recursive: true });
        const copied = await copyText(dir, ['cat-file', 'blob', Sha.parse(oid)], target);
        if (!('reason' in copied)) {
          manifest.files.push({ revision, path: file, ...copied });
          continue;
        }
        reason = copied.reason!;
      }
      const note = `Skipped ${revision}:${file.slice(0, 200)} (${reason}).`;
      if (important.has(file)) {
        manifest.incomplete = true;
        unsupported.add(`${revision}:${file}`);
        manifest.notes.push(note);
      } else unrelatedNotes.push(note);
    }
  }
  async function* diff() {
    const available = new Set(manifest.files.map(file => `${file.revision}:${file.path}`));
    for (const file of changed) {
      const old = file.oldPath ?? file.path;
      const text = !unsupported.has(`base:${old}`) && !unsupported.has(`head:${file.path}`);
      yield* gitOutput(dir, ['diff', '--no-ext-diff', '--no-textconv', '--find-renames',
        ...(text ? ['--unified=5', '--text'] : ['--stat']), mergeBase, head, '--', ...new Set([old, file.path])]);
      if (!text) {
        for (const [revision, source] of [['base', old], ['head', file.path]] as const) {
          if (!available.has(`${revision}:${source}`)) continue;
          yield `\ndiff --git ${revision}/${source}\nReviewable text for ${revision}/${source} starts at line 1:\n`;
          yield* createReadStream(path.join(dest, revision, source));
          yield '\n';
        }
      }
    }
  }
  await pipeline(diff(), createWriteStream(path.join(dest, 'diff.txt'), { flags: 'wx', mode: 0o444 }));
  const standards: { path: string; revision: string; file: string }[] = [];
  await mkdir(path.join(dest, 'standards'), { recursive: true });
  for (const rule of Rules) {
    const file = `standards/${path.basename(rule)}`;
    const target = path.join(dest, file);
    try {
      const copied = await copyText(dir, ['show', `${base}:${rule}`], target);
      if ('reason' in copied) throw new Error('Unsupported rule.');
      standards.push({ path: rule, revision: base, file });
    } catch {
      await rm(target, { force: true });
      manifest.incomplete = true; manifest.notes.push(`Repository review rule unavailable: ${rule}.`);
    }
  }
  for (const note of unrelatedNotes) manifest.notes.push(note);
  await writeFile(path.join(dest, 'standards.json'), JSON.stringify(standards, null, 2));
  await writeFile(path.join(dest, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}
