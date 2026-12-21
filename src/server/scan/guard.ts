import {
  defaultResolve,
  isAlwaysBlockedHostname,
  isBlockedAddress,
  isLocalHostname,
  parseIpLiteral,
  type Resolver,
} from '../security/ssrf.js';

export function cachedResolver(inner: Resolver = defaultResolve): Resolver {
  const cache = new Map<string, { at: number; addresses: string[] }>();
  return async (hostname: string) => {
    const hit = cache.get(hostname);
    if (hit && Date.now() - hit.at < 30_000) return hit.addresses;
    const addresses = await inner(hostname);
    cache.set(hostname, { at: Date.now(), addresses });
    return addresses;
  };
}

/** Block private and non-http targets. DNS failures fail open so a tracker attempt is still observable. */
export async function requestDecision(
  rawUrl: string,
  allowPrivate: boolean,
  resolve: Resolver,
): Promise<'allow' | 'block'> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'block';
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'about:') return 'allow';
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'block';

  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || isAlwaysBlockedHostname(host)) return 'block';
  if (!allowPrivate && isLocalHostname(host)) return 'block';
  const literal = parseIpLiteral(host);
  if (literal) return isBlockedAddress(literal, allowPrivate) ? 'block' : 'allow';

  try {
    const addresses = await promiseTimeout(resolve(host), 4000);
    if (!addresses.length) return 'block';
    for (const address of addresses) {
      const canonical = parseIpLiteral(address) ?? address;
      if (isBlockedAddress(canonical, allowPrivate)) return 'block';
    }
    return 'allow';
  } catch {
    return 'allow';
  }
}

function promiseTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
