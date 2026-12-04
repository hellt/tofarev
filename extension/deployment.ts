import { parse } from 'yaml';
import { parseModelRegistry, type ModelOption } from '../src/model-registry.js';
import { Repo, Sha } from '../src/types.js';

const RAW = 'https://raw.githubusercontent.com';

export function deployedRegistry(caller: string, bot: string, transport: typeof fetch = fetch) {
  Repo.parse(caller);
  Repo.parse(bot);
  let cached: { ref: string; options: ModelOption[] } | undefined;

  async function read(path: string) {
    const response = await transport(`${RAW}/${path}`, {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error('Public configuration is unavailable');
    return response.text();
  }

  return async (): Promise<ModelOption[] | null> => {
    try {
      const workflow = await read(`${caller}/HEAD/.github/workflows/tofarev.yml`);
      const review = parse(workflow, { schema: 'failsafe', maxAliasCount: 0 })?.jobs?.review;
      const ref = Sha.parse(review?.with?.bot_ref);
      const repository = Repo.parse(review?.with?.bot_repository);
      if (repository.toLowerCase() !== bot.toLowerCase()
        || review.uses !== `${repository}/.github/workflows/review.yml@${ref}`) return null;
      if (cached?.ref === ref) return cached.options;
      const options = [...parseModelRegistry(await read(`${bot}/${ref}/models.yaml`)).values()];
      cached = { ref, options };
      return options;
    } catch {
      return null;
    }
  };
}
