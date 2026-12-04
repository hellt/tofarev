import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { Readable } from 'node:stream';

export type PageTransport = (url: URL, signal: AbortSignal) => Promise<Response>;

const restricted = new BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) restricted.addSubnet(address, bits);
restricted.addSubnet('2001:db8::', 32, 'ipv6');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

function allowedUrl(raw: string | URL) {
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    !url.hostname.includes('.') || isIP(url.hostname) || /\.(?:localhost|local|internal)\.?$/i.test(url.hostname)) {
    throw new Error('Public program page required.');
  }
  url.hash = '';
  return url;
}

function publicPage(url: URL, signal: AbortSignal): Promise<Response> {
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = request(url, {
      signal, agent: false, headers: { Accept: 'text/html,text/plain,text/markdown' },
      lookup(host, options, callback) {
        // Connect to the vetted address from this lookup. Do not resolve the name again.
        lookup(host, { all: true }).then(addresses => {
          const address = addresses.find(({ address, family }) => (!options.family || family === options.family) &&
            (family === 4 ? !restricted.check(address) : globalV6.check(address, 'ipv6') && !restricted.check(address, 'ipv6')));
          if (!address) callback(new Error('Public program address required.'), '', 4);
          else if (options.all) callback(null, [address]);
          else callback(null, address.address, address.family);
        }, error => callback(error, '', 4));
      },
    }, incoming => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (value) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      const status = incoming.statusCode ?? 502;
      const body = [204, 205, 304].includes(status) ? null : Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
      if (!body) incoming.resume();
      resolve(new Response(body, { status, headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

export function programPages(links: string[], transport: PageTransport = publicPage) {
  const allowed = new Set(links.flatMap(link => {
    try { return [allowedUrl(link).href]; } catch { return []; }
  }));
  const claimed = new Set<string>();
  return async (raw: string, cancelled?: AbortSignal): Promise<string> => {
    let url = allowedUrl(raw);
    if (!allowed.has(url.href) || claimed.has(url.href)) throw new Error('Program page is outside the allowed scope.');
    claimed.add(url.href);
    const timeout = AbortSignal.timeout(30_000);
    const signal = cancelled ? AbortSignal.any([cancelled, timeout]) : timeout;
    for (let hop = 0; hop <= 4; hop++) {
      const response = await transport(url, signal);
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = allowedUrl(new URL(location, url));
        continue;
      }
      const type = response.headers.get('content-type') ?? '';
      if (!response.ok || !response.body || !/^text\/(?:html|plain|markdown)(?:[;\s]|$)/i.test(type)) {
        await response.body?.cancel(); throw new Error('Program page did not return text.');
      }
      const reader = response.body.getReader();
      const parts: Buffer[] = [];
      let bytes = 0;
      try {
        for (;;) {
          signal.throwIfAborted();
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.length;
          if (bytes > 512 * 1024) throw new Error('Program page exceeds the byte limit.');
          parts.push(Buffer.from(chunk.value));
        }
      } finally { await reader.cancel(); }
      const text = Buffer.concat(parts).toString('utf8');
      if (!/^text\/html/i.test(type)) return text.slice(0, 20_000);
      // Preserve text and headings from the bounded HTML response.
      return text.replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20_000);
    }
    throw new Error('Program page redirected too many times.');
  };
}
