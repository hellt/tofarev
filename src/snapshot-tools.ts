import { spawn } from 'node:child_process';
import { glob, open, realpath } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { defineTool, type ToolDefinition } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';

const pageBytes = 32 * 1024;
const pageItems = 100;
const Offset = Type.Optional(Type.Integer({ minimum: 0 }));
const File = Type.Optional(Type.String({ maxLength: 4096 }));
const content = (text: string) => ({ content: [{ type: 'text' as const, text }], details: undefined });

function contained(root: string, file: string) {
  const relative = path.relative(root, file);
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`);
}

async function scoped(root: string, file: string) {
  const candidate = path.resolve(root, file);
  if (!contained(root, candidate)) throw new Error('Path is outside the source snapshot.');
  const resolved = await realpath(candidate).catch(() => { throw new Error('Snapshot path is unavailable.'); });
  if (!contained(root, resolved)) throw new Error('Path is outside the source snapshot.');
  return resolved;
}

async function linePosition(file: FileHandle, line: number, signal?: AbortSignal) {
  const buf = Buffer.alloc(pageBytes);
  let position = 0;
  while (line > 1) {
    signal?.throwIfAborted();
    const { bytesRead } = await file.read(buf, 0, buf.length, position);
    if (!bytesRead) return position;
    for (let n = 0; n < bytesRead; n++) if (buf[n] === 10 && --line === 1) return position + n + 1;
    position += bytesRead;
  }
  return position;
}

async function page(file: FileHandle, offset: number, bytes: number) {
  const buf = Buffer.alloc(bytes + 1);
  const { bytesRead } = await file.read(buf, 0, buf.length, offset);
  let used = Math.min(bytes, bytesRead);
  if (bytesRead > bytes) while (used && (buf[used]! & 0xc0) === 0x80) used--;
  if (used && (buf[0]! & 0xc0) === 0x80) throw new Error('Use the byte offset returned by the preceding read.');
  return { text: buf.subarray(0, used).toString('utf8'), next: bytesRead > used ? offset + used : undefined };
}

export async function* diffPages(file: string, signal?: AbortSignal, bytes = pageBytes) {
  const handle = await open(file, 'r');
  try {
    let offset: number | undefined = 0;
    let header = '', hunk = '';
    let oldLine = 0, newLine = 0, pendingLine = '';
    while (offset !== undefined) {
      signal?.throwIfAborted();
      const p: Awaited<ReturnType<typeof page>> = await page(handle, offset, bytes);
      if (!p.text) break;
      const label = [header, hunk && `${hunk} (near base line ${oldLine}, head line ${newLine})`].filter(Boolean).join('\n');
      yield { offset, next: p.next ?? offset + Buffer.byteLength(p.text), label, text: p.text };
      const lines = (pendingLine + p.text).split('\n');
      pendingLine = p.next === undefined ? '' : lines.pop()!.slice(0, 8200);
      for (const line of lines) {
        if (line.startsWith('diff --git ')) { header = line.slice(0, 8200); hunk = ''; }
        else if (line.startsWith('@@ ')) {
          hunk = line.slice(0, 200);
          const range = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
          oldLine = Number(range?.[1] ?? 0);
          newLine = Number(range?.[2] ?? 0);
        } else if (hunk && line) {
          if (line[0] === ' ' || line[0] === '-') oldLine++;
          if (line[0] === ' ' || line[0] === '+') newLine++;
        }
      }
      offset = p.next;
    }
  } finally { await handle.close(); }
}

export function snapshotTools(root: string): ToolDefinition[] {
  return [
    defineTool({
      name: 'read', label: 'Read snapshot file', description: 'Read a snapshot file. offset is a 1-based line. Continue with next byteOffset.',
      parameters: Type.Object({ path: File, filePath: File, offset: Offset, byteOffset: Offset,
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 2000 })) }),
      async execute(_id, args, signal) {
        const target = await scoped(root, args.path ?? args.filePath ?? '');
        const file = await open(target, 'r');
        try {
          if (!(await file.stat()).isFile()) throw new Error('A snapshot file is required.');
          const offset = args.byteOffset ?? await linePosition(file, args.offset ?? 1, signal);
          const p = await page(file, offset, pageBytes);
          let end = p.text.length;
          if (args.limit) {
            let cursor = 0;
            for (let i = 0; i < args.limit; i++) {
              const next = p.text.indexOf('\n', cursor);
              if (next < 0) break;
              cursor = next + 1;
              if (i + 1 === args.limit) end = cursor;
            }
          }
          const text = p.text.slice(0, end);
          const next = end < p.text.length ? offset + Buffer.byteLength(text) : p.next;
          return content(text + (next === undefined ? '' : `\n[Continue with byteOffset=${next}]`));
        } finally { await file.close(); }
      },
    }),
    defineTool({
      name: 'grep', label: 'Search snapshot text', description: 'Search the snapshot with a regular expression. Continue with the next offset.',
      parameters: Type.Object({ pattern: Type.String({ maxLength: 4096 }), path: File,
        include: File, offset: Offset }),
      async execute(_id, { pattern, path: requested, include, offset = 0 }, signal) {
        const target = await scoped(root, requested ?? '.');
        const args = ['--no-config', '--no-ignore', '--hidden', '--line-number', '--with-filename',
          '--max-columns', '256', '--max-columns-preview', ...(include ? ['--glob', include] : []),
          '--regexp', pattern, '--', target];
        const child = spawn('rg', args, { cwd: root, signal, stdio: ['ignore', 'pipe', 'ignore'] });
        const exited = new Promise<number | null>(resolve => {
          child.once('error', () => resolve(null));
          child.once('close', resolve);
        });
        const matches: string[] = [];
        let seen = 0;
        try {
          for await (const line of createInterface({ input: child.stdout })) {
            if (seen++ < offset) continue;
            if (matches.length === pageItems) return content(matches.join('\n') + `\n[Continue with offset=${offset + pageItems}]`);
            matches.push(line.startsWith(root + path.sep) ? line.slice(root.length + 1) : line);
          }
          const status = await exited;
          if (status !== 0 && status !== 1) throw new Error('Snapshot search failed.');
          return content(matches.length ? matches.join('\n') : 'No matches.');
        } finally { if (child.exitCode === null) child.kill(); }
      },
    }),
    defineTool({
      name: 'glob', label: 'Match snapshot files', description: 'Match snapshot paths by glob. Continue with the next offset.',
      parameters: Type.Object({ pattern: Type.String({ maxLength: 4096 }), path: File, offset: Offset }),
      async execute(_id, { pattern, path: requested, offset = 0 }, signal) {
        const cwd = await scoped(root, requested ?? '.');
        if (path.isAbsolute(pattern) || pattern.includes('\\') || pattern.split('/').includes('..') || pattern.includes('{')) {
          throw new Error('Use a relative snapshot glob without parent segments or braces.');
        }
        const matches: string[] = [];
        let seen = 0;
        for await (const file of glob(pattern, { cwd })) {
          signal?.throwIfAborted();
          let resolved: string;
          try { resolved = await scoped(root, path.join(cwd, file)); } catch { continue; }
          if (seen++ < offset) continue;
          if (matches.length === pageItems) return content(matches.join('\n') + `\n[Continue with offset=${offset + pageItems}]`);
          matches.push(path.relative(root, resolved));
        }
        return content(matches.length ? matches.join('\n') : 'No matches.');
      },
    }),
  ];
}
