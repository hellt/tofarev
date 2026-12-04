declare const CALLER_REPOSITORY: string;
declare const BOT_REPOSITORY: string;

type RegistryReply = import('../src/model-registry.js').ModelOption[] | null;
declare const chrome: {
  runtime: {
    sendMessage(message: string): Promise<RegistryReply>;
    onMessage: {
      addListener(listener: (message: unknown, sender: { url?: string; frameId?: number },
        reply: (registry: RegistryReply) => void) => true | undefined): void;
    };
  };
};
