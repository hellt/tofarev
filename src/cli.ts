import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { GitHub } from './github.js';
import { admit } from './requests.js';
import { prepare, progress, publish, readJson, readPrepared } from './pipeline.js';
import { review } from './review.js';
import { exampleReport } from './preview.js';
import { consumerWorkflow } from './consumer.js';
import { evaluate, probe } from './evaluation.js';
import { publishSession } from './pages.js';
import { ReviewOutputSchema, SessionUrl } from './types.js';
import { DigestOutputSchema, digest, failedDigest } from './digest.js';

async function output(key: string, value: string) {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}
async function main() {
  const [command, arg, extra, sessionFile] = process.argv.slice(2);
  const c = config(process.env.TOFAREV_CONFIG ? await readJson(process.env.TOFAREV_CONFIG) : {});
  const event = async () => readJson(process.env.GITHUB_EVENT_PATH!);
  const api = () => new GitHub(process.env.TOFAREV_GITHUB_TOKEN ?? '');
  switch (command) {
    case 'admit': {
      const accepted = !!admit(await event(), process.env.GITHUB_EVENT_NAME ?? '', c);
      await output('accepted', String(accepted)); console.log(JSON.stringify({ accepted })); break;
    }
    case 'prepare': {
      if (!arg) throw new Error('Preparation directory required');
      const p = await prepare(await event(), process.env.GITHUB_EVENT_NAME ?? '', c, api(), arg,
        `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`);
      await output('ready', String(!!p?.ready)); await output('model', p?.request.model ?? '');
      await output('model_id', p?.request.modelId ?? '');
      console.log(JSON.stringify({ ready: !!p?.ready, model: p?.request.model ?? null }));
      if (p && !p.ready) process.exitCode = 1;
      break;
    }
    case 'review': {
      if (!arg) throw new Error('Source directory required');
      let result;
      const controller = new AbortController();
      const stop = () => controller.abort();
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
      const stopAt = Number(process.env.TOFAREV_STOP_AT);
      const timer = Number.isFinite(stopAt) && stopAt > 0 ? setTimeout(stop, Math.max(0, stopAt - Date.now())) : undefined;
      try { result = await review(arg, c, { model: process.env.TOFAREV_MODEL || undefined,
        modelId: process.env.TOFAREV_MODEL_ID || undefined, signal: controller.signal }); }
      catch { result = { result: null, failed: true, notes: ['Reviewer initialization failed; check model access and TOFAREV_API_KEY.'] }; }
      finally {
        clearTimeout(timer);
        process.removeListener('SIGINT', stop);
        process.removeListener('SIGTERM', stop);
      }
      console.log(JSON.stringify(result));
      if (result.failed) process.exitCode = 1;
      break;
    }
    case 'publish': {
      if (!arg) throw new Error('Preparation directory required');
      let result: unknown = null;
      if (extra) {
        try { result = ReviewOutputSchema.parse(await readJson(extra)); }
        catch {
          try { result = ReviewOutputSchema.parse(await readJson(path.join(path.dirname(extra), 'session/progress.json'))); }
          catch { /* Publication can report an unavailable review. */ }
        }
      }
      if (sessionFile) {
        try {
          const session = await readJson(sessionFile, 1024) as { url?: unknown };
          const url = SessionUrl.parse(session.url);
          const parsed = ReviewOutputSchema.safeParse(result);
          result = { ...(parsed.success ? parsed.data : { result: null, failed: true, notes: ['Reviewer result was unavailable or invalid.'] }), sessionUrl: url };
        } catch { /* Preserve valid findings if the export was unavailable. */ }
      }
      const published = await publish(await readPrepared(arg, result), result, c, api(), process.env.TOFAREV_REVIEW_STATUS);
      console.log(JSON.stringify(published));
      if ('state' in published && published.state === 'failed') process.exitCode = 1;
      break;
    }
    case 'progress': {
      if (!arg || !extra) throw new Error('Preparation and session files required');
      console.log(JSON.stringify(await progress(await readJson(path.join(arg, 'prepared.json')), await readJson(extra, 1024), c, api())));
      break;
    }
    case 'publish-session': {
      if (!arg) throw new Error('Session snapshot required');
      const result = await publishSession(await readJson(arg), c, process.env.GITHUB_RUN_ID ?? '',
        process.env.GITHUB_RUN_ATTEMPT ?? '', process.env.TOFAREV_PAGES_DEPLOY_KEY ?? '');
      console.log(JSON.stringify(result));
      break;
    }
    case 'digest': {
      if (!arg) throw new Error('Prompt file required');
      let result;
      try { result = await digest(arg, c); }
      catch { result = failedDigest('Digest writer initialization failed; check the prompt file, model access and TOFAREV_API_KEY.'); }
      console.log(JSON.stringify(result));
      if (result.failed) process.exitCode = 1;
      break;
    }
    case 'digest-files': {
      if (!arg || !extra) throw new Error('Digest result and output directory required');
      const result = DigestOutputSchema.parse(await readJson(arg, 2_000_000));
      await mkdir(extra, { recursive: true });
      await writeFile(path.join(extra, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
      if (result.markdown) await writeFile(path.join(extra, 'digest.md'), result.markdown);
      console.log(JSON.stringify({ key: result.key, failed: result.failed, notes: result.notes, stats: result.stats }, null, 2));
      if (result.failed || !result.markdown) process.exitCode = 1;
      break;
    }
    case 'preview': console.log(exampleReport(arg)); break;
    case 'consumer': process.stdout.write(consumerWorkflow(arg ?? '', extra ?? '')); break;
    case 'probe': console.log(JSON.stringify(await probe(), null, 2)); break;
    case 'evaluate': console.log(JSON.stringify(await evaluate(arg), null, 2)); break;
    default: throw new Error('Usage: tofarev admit|prepare DIR|review SOURCE|publish PREP RESULT [SESSION]|publish-session SNAPSHOT|progress PREP SESSION|digest PROMPT|digest-files RESULT DIR|preview [MODE]|consumer OWNER/REPO SHA|probe|evaluate');
  }
}
main().catch(() => { console.error(process.argv[2] === 'probe' || process.argv[2] === 'evaluate' ? 'Live check failed: require TOFAREV_LIVE=1, TOFAREV_API_KEY, access to zai-org/GLM-5.3-Flash, tool calling and valid structured output.' : 'ToFaRev operation failed. Check configuration, credentials and workflow artifacts; no successful publication is claimed.'); process.exitCode = 1; });
