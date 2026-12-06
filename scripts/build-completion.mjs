import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const [caller = 'srl-labs/containerlab', bot = 'hellt/tofarev', ...rest] = process.argv.slice(2);
const repository = /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i;
if (rest.length || [caller, bot].some(value => value.length > 201 || !repository.test(value))) {
  throw new Error('Usage: npm run build:completion -- [caller-owner/repo] [bot-owner/repo]');
}

const outdir = 'dist/chrome-extension';
await mkdir(outdir, { recursive: true });
await build({
  entryPoints: ['extension/background.ts', 'extension/content.ts'],
  bundle: true,
  minify: true,
  target: 'chrome120',
  outdir,
  define: { CALLER_REPOSITORY: JSON.stringify(caller), BOT_REPOSITORY: JSON.stringify(bot) },
});
await copyFile('extension/content.css', `${outdir}/content.css`);
await writeFile(`${outdir}/manifest.json`, JSON.stringify({
  manifest_version: 3,
  name: 'ToFaRev completions',
  version: '0.1.1',
  minimum_chrome_version: '120',
  description: 'Complete ToFaRev commands and model selectors in GitHub pull request comments.',
  host_permissions: ['https://raw.githubusercontent.com/*'],
  background: { service_worker: 'background.js' },
  content_scripts: [{
    matches: [`https://github.com/${caller}`, `https://github.com/${caller}/*`],
    js: ['content.js'],
    css: ['content.css'],
  }],
}, null, 2) + '\n');
