const MULTI_PART_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'co.in',
  'com.in',
  'org.in',
  'net.in',
  'gen.in',
  'firm.in',
  'ind.in',
  'co.jp',
  'com.au',
  'net.au',
  'org.au',
  'com.br',
  'co.za',
  'com.mx',
  'co.nz',
  'com.sg',
  'co.kr',
  'com.tr',
  'com.hk',
  'com.tw',
  'co.id',
  'com.ar',
]);

export function registrableDomain(host: string): string {
  const normalized = host.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!normalized || isIpHost(normalized)) return normalized;
  const parts = normalized.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const last2 = parts.slice(-2).join('.');
  if (MULTI_PART_SUFFIXES.has(last2) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return last2;
}

export function isIpHost(host: string): boolean {
  if (host.includes(':')) return true;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

export function sameParty(pageHost: string, otherHost: string): boolean {
  const a = registrableDomain(pageHost);
  const b = registrableDomain(otherHost.replace(/^\./, ''));
  return a !== '' && a === b;
}
