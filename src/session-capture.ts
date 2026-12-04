import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { TranscriptEvent } from './pi.js';
import { SessionSnapshotSchema, type SessionSnapshot } from './session.js';

export async function writeAtomic(directory: string, name: string, data: unknown) {
  await mkdir(directory, { recursive: true });
  const temp = path.join(directory, name + '.tmp');
  await writeFile(temp, JSON.stringify(data));
  await rename(temp, path.join(directory, name));
}

export function sessionCapture(directory: string, repository: string, head: string) {
  const info = { id: 'ses_' + randomUUID().replaceAll('-', ''), title: 'ToFaRev review' };
  const maxBytes = 18_000_000;
  const messages: SessionSnapshot['messages'] = [];
  const calls = new Map<string, Record<string, unknown>>();
  let bytes = 0, omitted = false;
  let inFlight: Promise<void> | undefined;
  function collect(event: TranscriptEvent) {
    bytes += Buffer.byteLength(JSON.stringify(event));
    if (bytes > maxBytes) { omitted = true; return; }
    if (event.role === 'tool') {
      const state = calls.get(event.id);
      if (state) Object.assign(state, { status: event.error ? 'error' : 'completed', output: event.output });
      calls.delete(event.id);
      return;
    }
    const parts = event.parts.map(part => {
      if (part.type !== 'tool') return part;
      const state = { status: 'pending', input: part.input };
      if (typeof part.id === 'string') calls.set(part.id, state);
      return { type: 'tool', tool: part.tool, state };
    });
    messages.push({ info: { role: event.role, time: { created: event.time } }, parts });
  }
  async function snapshot(state: SessionSnapshot['state'], report?: string) {
    try {
      const data = SessionSnapshotSchema.parse({
        version: 1, repository, head, info, state, updatedAt: new Date().toISOString(),
        messages: omitted ? [...messages, { info: { role: 'assistant' },
          parts: [{ type: 'text', text: 'Additional activity exceeded the transcript export size.' }] }] : messages,
        ...(report ? { report } : {}),
      });
      if (Buffer.byteLength(JSON.stringify(data)) > 20_000_000) throw new Error('Snapshot too large');
      await writeAtomic(directory, 'snapshot.json', data);
    } catch { console.error('Session snapshot unavailable; retaining the last successful export.'); }
  }
  const timer = setInterval(() => {
    inFlight ??= snapshot('running').finally(() => { inFlight = undefined; });
  }, 15_000);
  timer.unref();
  return { collect, start: () => snapshot('running'), finish: async (failed: boolean, report?: string) => {
    clearInterval(timer);
    await inFlight;
    await snapshot(failed ? 'failed' : 'completed', report);
  } };
}
