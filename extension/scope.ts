export const REGISTRY_MESSAGE = 'tofarev:registry';

export function isRepository(url: URL, repository: string): boolean {
  const path = url.pathname.toLowerCase();
  const root = `/${repository.toLowerCase()}`;
  return url.origin === 'https://github.com' && (path === root || path.startsWith(`${root}/`));
}

export function isConversation(url: URL, repository: string): boolean {
  return isRepository(url, repository) && /^\/pull\/[1-9]\d*\/?$/i.test(url.pathname.slice(repository.length + 1));
}
