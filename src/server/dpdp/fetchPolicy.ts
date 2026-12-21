import { ScanError } from '../errors.js';
import { validateScanUrl } from '../security/ssrf.js';

const MAX_BYTES = 1_000_000;
const MAX_HOPS = 5;

export async function fetchPolicyText(
  start: string,
  allowPrivate: boolean,
): Promise<{ finalUrl: string; text: string; contentType: string }> {
  let current = start;
  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    const url = await validateScanUrl(current, { allowPrivate });
    current = url.toString();
    const response = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
        'user-agent': 'RedhandedAudit/1.0 (+https://github.com/rajisded/redhanded)',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new ScanError('policy', 'The privacy policy redirected without a location.');
      current = new URL(location, current).toString();
      continue;
    }
    if (!response.ok) {
      throw new ScanError('policy', `The privacy policy returned HTTP ${response.status}.`);
    }
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('pdf') || contentType.includes('octet-stream')) {
      throw new ScanError('policy', 'The privacy policy is not an HTML page, so its text could not be checked.');
    }
    const buffer = await response.arrayBuffer();
    const slice = buffer.byteLength > MAX_BYTES ? buffer.slice(0, MAX_BYTES) : buffer;
    const text = new TextDecoder('utf-8', { fatal: false }).decode(slice);
    return { finalUrl: current, text, contentType };
  }
  throw new ScanError('policy', 'The privacy policy redirected too many times.');
}
