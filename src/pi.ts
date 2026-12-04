import { fork } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CatalogModel } from './models.js';

export const proxyCredential = 'local-proxy';
export const frameBytes = 32 * 1024 * 1024;

export type WorkerOptions = {
  endpoint: string;
  model: CatalogModel;
  contextWindow: number;
  maxTokens: number;
  system: string;
  source?: string;
  pages?: boolean;
  transcript?: boolean;
};

export type PromptResult = { text: string; stop: string; compacted: boolean; overflow?: boolean };
export type TranscriptEvent =
  | { role: 'user' | 'assistant'; time: number; parts: { type: string; [key: string]: unknown }[] }
  | { role: 'tool'; id: string; output: string; error: boolean };

type Command =
  | { type: 'init'; options: WorkerOptions }
  | { type: 'prompt'; text: string }
  | { type: 'compact' };

export async function startPi(options: WorkerOptions, hooks: {
  signal?: AbortSignal;
  transcript?: (event: TranscriptEvent) => void;
  webfetch?: (url: string, signal?: AbortSignal) => Promise<string>;
} = {}) {
  const working = await mkdtemp(path.join(os.tmpdir(), 'tofarev-pi-'));
  const child = fork(fileURLToPath(new URL('./pi-worker.js', import.meta.url)), [], {
    cwd: working, execArgv: [], env: { PATH: process.env.PATH, HOME: working, PI_CODING_AGENT_DIR: working },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  const tools = new AbortController();
  let pending: { resolve: (value: PromptResult) => void; reject: (error: Error) => void } | undefined;
  let closed = false;
  const fail = () => {
    pending?.reject(new Error('Pi worker stopped.'));
    pending = undefined;
  };
  const exited = new Promise<void>(resolve => {
    const finish = () => { closed = true; fail(); resolve(); };
    child.once('error', finish);
    child.once('exit', finish);
  });
  const stop = () => { tools.abort(); child.kill('SIGTERM'); fail(); };
  child.on('disconnect', fail);
  const close = async () => {
    hooks.signal?.removeEventListener('abort', stop);
    if (!closed) stop();
    const timer = setTimeout(() => child.kill('SIGKILL'), 2_000);
    try { await exited; } finally { clearTimeout(timer); await rm(working, { recursive: true, force: true }); }
  };
  hooks.signal?.addEventListener('abort', stop, { once: true });
  child.on('message', async (msg: { type?: string; result?: PromptResult; event?: TranscriptEvent; id?: number; url?: string }) => {
    if (msg.type === 'transcript' && msg.event) hooks.transcript?.(msg.event);
    if (msg.type === 'webfetch') {
      let text: string | undefined;
      try { text = await hooks.webfetch?.(msg.url!, tools.signal); } catch { /* The tool supplies a safe diagnostic. */ }
      if (child.connected) child.send({ type: 'page', id: msg.id, text }, () => {});
    }
    if (msg.type === 'result' || msg.type === 'error') {
      const current = pending;
      pending = undefined;
      if (msg.result) current?.resolve(msg.result);
      else current?.reject(new Error('Pi worker operation failed.'));
    }
  });
  const command = (msg: Command) => new Promise<PromptResult>((resolve, reject) => {
    if (closed || !child.connected || pending || hooks.signal?.aborted || Buffer.byteLength(JSON.stringify(msg)) > frameBytes) {
      return reject(new Error('Pi worker is unavailable for this request.'));
    }
    pending = { resolve, reject };
    child.send(msg, error => { if (error) fail(); });
  });
  try {
    await command({ type: 'init', options });
  } catch (error) {
    await close();
    throw error;
  }
  return { prompt: (text: string) => command({ type: 'prompt', text }), compact: () => command({ type: 'compact' }), close };
}
