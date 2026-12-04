import { deployedRegistry } from './deployment.js';
import { isRepository, REGISTRY_MESSAGE } from './scope.js';

const load = deployedRegistry(CALLER_REPOSITORY, BOT_REPOSITORY);

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // The content script checks the current route. Chrome reports the original document URL here.
  if (message !== REGISTRY_MESSAGE || sender.frameId !== 0 || !sender.url || !isRepository(new URL(sender.url), CALLER_REPOSITORY)) return;
  void load().then(reply);
  return true;
});
