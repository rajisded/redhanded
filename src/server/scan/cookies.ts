const EXACT = new Set([
  'fr',
  'ide',
  'muid',
  '_fbp',
  '_fbc',
  'bcookie',
  'bscookie',
  'lidc',
  'hubspotutk',
]);

const PREFIXES = [
  '_ga',
  '_gid',
  '_gat',
  '_gcl',
  '_gac',
  '_fbp',
  '_fbc',
  '_uet',
  '_hj',
  '_clck',
  '_clsk',
  'mp_',
  '_mixpanel',
  'ajs_',
  '__hs',
  'hubspot',
  'intercom-',
  '_ttp',
  '_pin_unauth',
  '_pinterest_',
  '_cq_',
  '_ym_',
  '_pk_',
  'ln_or',
];

export function isTrackingCookie(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return false;
  if (EXACT.has(normalized)) return true;
  return PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
