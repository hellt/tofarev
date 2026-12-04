import path from 'node:path';
import { createAgentSession, DefaultResourceLoader, defineTool, getLatestCompactionEntry, ModelRuntime, SessionManager, SettingsManager,
  type AgentSession, type ExtensionFactory, type ProviderConfig, type ToolDefinition } from '@earendil-works/pi-coding-agent';
import { createTokenFactoryExtension } from 'tokenfactory-pi';
import { Type } from 'typebox';
import { snapshotTools } from './snapshot-tools.js';
import { frameBytes, proxyCredential, type PromptResult, type WorkerOptions } from './pi.js';

let session: AgentSession;
let latest: PromptResult | undefined;
let compacted = false;
let pruneSummarizedHistory: (() => Promise<void>) | undefined;
let pageId = 0;
const pages = new Map<number, (text?: string) => void>();

function send(msg: { type: string; [key: string]: unknown }) {
  if (Buffer.byteLength(JSON.stringify(msg)) <= frameBytes) process.send?.(msg, () => {});
  else if (msg.type === 'result') process.send?.({ type: 'error' }, () => {});
}

async function setup(options: WorkerOptions) {
  const cwd = process.cwd();
  const endpoint = new URL(options.endpoint);
  if (endpoint.protocol !== 'http:' || endpoint.hostname !== '127.0.0.1' || endpoint.pathname !== '/v1' ||
    endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error('Invalid inference proxy');
  const runtime = await ModelRuntime.create({ authPath: path.join(cwd, 'auth.json'), modelsPath: null, refreshOnCreate: false });
  const extension: ExtensionFactory = async api => {
    await createTokenFactoryExtension({
      configPath: path.join(cwd, 'tokenfactory-overrides.json'),
      environment: { NEBIUS_API_KEY: proxyCredential },
      fetchImpl: async () => Response.json({ data: [{
        ...options.model, context_length: options.contextWindow,
        architecture: { modality: 'text->text' },
        supported_features: options.model.supported_features ?? ['tools', 'reasoning'],
      }] }),
    })({
      ...api,
      registerProvider(name: unknown, configuration?: ProviderConfig) {
        if (name !== 'nebius' || !configuration?.models?.some(m => m.id === options.model.id)) throw new Error('Invalid provider');
        runtime.registerProvider(name, { ...configuration, apiKey: proxyCredential, baseUrl: endpoint.href,
          models: configuration.models.filter(m => m.id === options.model.id).map(m => ({
            ...m, baseUrl: endpoint.href, contextWindow: options.contextWindow, maxTokens: options.maxTokens,
          })),
        });
      },
    });
  };
  const settings = SettingsManager.inMemory({
    retry: { enabled: false },
    compaction: {
      enabled: true,
      reserveTokens: Math.min(options.maxTokens, 16_384, Math.floor(options.contextWindow / 4)),
      keepRecentTokens: Math.min(20_000, Math.floor(options.contextWindow / 4)),
    },
  });
  const loader = new DefaultResourceLoader({
    cwd, agentDir: cwd, settingsManager: settings, noExtensions: true, noContextFiles: true,
    noSkills: true, noPromptTemplates: true, noThemes: true, systemPrompt: options.system, appendSystemPrompt: [],
    extensionFactories: [extension],
  });
  await loader.reload();
  const model = runtime.getModel('nebius', options.model.id);
  if (!model || model.baseUrl !== endpoint.href || loader.getExtensions().errors.length) throw new Error('Provider unavailable');
  const customTools: ToolDefinition[] = options.source ? snapshotTools(options.source) : [];
  if (options.pages) customTools.push(defineTool({
    name: 'webfetch', label: 'Fetch program page', description: 'Fetch an eligible program page as source text.',
    parameters: Type.Object({ url: Type.String({ maxLength: 8192 }) }),
    async execute(_id, { url }) {
      const id = ++pageId;
      const text = await new Promise<string | undefined>(resolve => {
        pages.set(id, resolve);
        send({ type: 'webfetch', id, url });
      });
      if (text === undefined) throw new Error('Program page is unavailable or outside the allowed scope.');
      return { content: [{ type: 'text', text }], details: undefined };
    },
  }));
  const onEvent: Parameters<AgentSession['subscribe']>[0] = event => {
    if (event.type === 'entry_appended' && event.entry.type === 'compaction') compacted = true;
    if (event.type !== 'message_end') return;
    const message = event.message;
    if (message.role === 'assistant') {
      latest = { text: message.content.map(part => part.type === 'text' ? part.text : '').join(''), stop: message.stopReason, compacted, overflow: /maximum context length exceeded/i.test(message.errorMessage ?? '') };
      if (options.transcript) send({ type: 'transcript', event: { role: 'assistant', time: message.timestamp,
        parts: message.content.flatMap((part): { type: string; [key: string]: unknown }[] => {
          if (part.type === 'text' || part.type === 'thinking') return [{ type: part.type === 'thinking' ? 'reasoning' : 'text', text: part.type === 'text' ? part.text : part.thinking }];
          return [{ type: 'tool', id: part.id, tool: part.name, input: part.arguments }];
        }) } });
    }
    if (options.transcript && message.role === 'user') send({ type: 'transcript', event: {
      role: 'user', time: message.timestamp, parts: typeof message.content === 'string'
        ? [{ type: 'text', text: message.content }] : message.content.filter(part => part.type === 'text'),
    } });
    if (options.transcript && message.role === 'toolResult') send({ type: 'transcript', event: {
      role: 'tool', id: message.toolCallId, output: message.content.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n'), error: message.isError,
    } });
  };
  const openSession = async (sessionManager: SessionManager) => {
    const next = await createAgentSession({
      cwd, agentDir: cwd, modelRuntime: runtime, model, thinkingLevel: model.reasoning ? 'high' : 'off', resourceLoader: loader,
      settingsManager: settings, sessionManager, customTools, tools: customTools.map(tool => tool.name),
    });
    session?.dispose();
    session = next.session;
    session.subscribe(onEvent);
  };
  await openSession(SessionManager.inMemory(cwd));
  if (options.source) pruneSummarizedHistory = async () => {
    const manager = session.sessionManager;
    const header = manager.getHeader();
    const branch = manager.getBranch();
    const checkpoint = getLatestCompactionEntry(branch);
    const retained = branch.findIndex(entry => entry.id === checkpoint?.firstKeptEntryId);
    if (!header || retained <= 0) return;
    // Pi keeps the prior entries for its session tree. The review only uses the current branch.
    const tail = branch.slice(retained);
    tail[0] = { ...tail[0]!, parentId: null };
    await openSession(SessionManager.inMemory(cwd, undefined, [header, ...tail]));
  };
}

function result(): PromptResult {
  return latest ? { ...latest, compacted } : { text: '', stop: 'stop', compacted };
}

process.on('message', async (message: { type: string; options?: WorkerOptions; text?: string; id?: number }) => {
  if (message.type === 'page') {
    pages.get(message.id!)?.(message.text);
    pages.delete(message.id!);
    return;
  }
  try {
    latest = undefined;
    compacted = false;
    if (message.type === 'init') await setup(message.options!);
    else if (message.type === 'compact') { await session.compact(); compacted = true; }
    else if (message.type === 'prompt') await session.prompt(message.text!, { expandPromptTemplates: false });
    const output = result();
    if (compacted) await pruneSummarizedHistory?.();
    send({ type: 'result', result: output });
  } catch { send({ type: 'error' }); }
});
process.on('disconnect', () => { session?.dispose(); process.exit(); });
