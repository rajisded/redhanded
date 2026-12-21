import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { ScanError } from '../errors.js';

export type Resolver = (hostname: string) => Promise<string[]>;

export interface ValidateOptions {
  resolve?: Resolver;
  /** Allow loopback and RFC1918. Link-local and metadata hosts stay blocked. */
  allowPrivate?: boolean;
}

const METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
  'instance-data.ec2.internal',
]);

export async function defaultResolve(hostname: string): Promise<string[]> {
  const results = await lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => entry.address);
}

export function normalizeUserUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new ScanError('invalid', 'Enter a URL.');
  if (trimmed.length > 2048) throw new ScanError('invalid', 'That URL is too long.');
  if (/[\s]/.test(trimmed)) throw new ScanError('invalid', 'The URL cannot contain spaces.');
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export async function validateScanUrl(input: string, opts: ValidateOptions = {}): Promise<URL> {
  let raw: string;
  try {
    raw = normalizeUserUrl(input);
  } catch (error) {
    if (error instanceof ScanError) throw error;
    throw new ScanError('invalid', 'Enter a public http or https URL.');
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ScanError('invalid', 'Enter a public http or https URL.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ScanError('ssrf', 'Only public http and https URLs can be audited.');
  }
  if (url.username || url.password) {
    throw new ScanError('ssrf', 'URLs with embedded credentials are blocked.');
  }
  if (!url.hostname) {
    throw new ScanError('invalid', 'That URL is missing a host.');
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (isAlwaysBlockedHostname(host)) {
    throw new ScanError('ssrf', blockedMessage());
  }
  if (!opts.allowPrivate && isLocalHostname(host)) {
    throw new ScanError('ssrf', blockedMessage());
  }

  const literal = parseIpLiteral(host);
  if (literal) {
    if (isBlockedAddress(literal, opts.allowPrivate === true)) {
      throw new ScanError('ssrf', blockedMessage());
    }
    return url;
  }

  const resolve = opts.resolve ?? defaultResolve;
  let addresses: string[];
  try {
    addresses = await promiseTimeout(resolve(host), 5000, 'dns');
  } catch (error) {
    if (error instanceof ScanError) throw error;
    throw new ScanError('dns', 'The hostname could not be resolved.');
  }
  if (!addresses.length) {
    throw new ScanError('dns', 'The hostname could not be resolved.');
  }
  for (const address of addresses) {
    const canonical = parseIpLiteral(address) ?? address;
    if (isBlockedAddress(canonical, opts.allowPrivate === true)) {
      throw new ScanError('ssrf', blockedMessage());
    }
  }
  return url;
}

export function isBlockedAddress(address: string, allowPrivate: boolean): boolean {
  const literal = parseIpLiteral(address);
  if (!literal) return true;
  if (literal.includes(':')) return isBlockedIpv6(literal, allowPrivate);
  return isBlockedIpv4(literal, allowPrivate);
}

/** Parse dotted, decimal, octal, hex, and shortened IPv4 literals, plus IPv6. */
export function parseIpLiteral(host: string): string | null {
  const bare = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!bare) return null;
  if (bare.includes(':')) {
    const expanded = expandIpv6(bare);
    return expanded ? ipv6ToString(expanded) : null;
  }
  const v4 = parseIpv4Literal(bare);
  return v4;
}

export function isLocalHostname(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, '');
  return name === 'localhost' || name.endsWith('.localhost') || name.endsWith('.local');
}

export function isAlwaysBlockedHostname(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, '');
  if (METADATA_HOSTS.has(name)) return true;
  if (name.endsWith('.internal') || name === 'internal') return true;
  if (name.endsWith('.localdomain')) return true;
  return false;
}

function blockedMessage(): string {
  return 'That URL points at a private, local, or metadata address. Redhanded only audits public websites.';
}

function parseIpv4Literal(host: string): string | null {
  if (host.includes(':')) return null;
  const parts = host.split('.');
  if (parts.length < 1 || parts.length > 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    const value = parseIpPart(part);
    if (value === null) return null;
    nums.push(value);
  }
  const lastBits = 8 * (5 - nums.length);
  for (let i = 0; i < nums.length - 1; i += 1) {
    if (nums[i]! > 255) return null;
  }
  const maxLast = 2 ** lastBits - 1;
  if (nums[nums.length - 1]! > maxLast) return null;

  let value = 0;
  if (nums.length === 4) value = ((nums[0]! << 24) >>> 0) + (nums[1]! << 16) + (nums[2]! << 8) + nums[3]!;
  else if (nums.length === 3) value = ((nums[0]! << 24) >>> 0) + (nums[1]! << 16) + nums[2]!;
  else if (nums.length === 2) value = ((nums[0]! << 24) >>> 0) + nums[1]!;
  else value = nums[0]!;
  return intToIpv4(value >>> 0);
}

function parseIpPart(part: string): number | null {
  if (!part) return null;
  if (/^0x[0-9a-f]+$/i.test(part)) {
    const value = Number.parseInt(part.slice(2), 16);
    return Number.isFinite(value) ? value : null;
  }
  if (/^0[0-7]+$/.test(part)) {
    const value = Number.parseInt(part, 8);
    return Number.isFinite(value) ? value : null;
  }
  if (/^[0-9]+$/.test(part)) {
    const value = Number(part);
    return Number.isSafeInteger(value) ? value : null;
  }
  return null;
}

function intToIpv4(value: number): string {
  return [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ].join('.');
}

function isBlockedIpv4(ip: string, allowPrivate: boolean): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts as [number, number, number, number];
  if (a === 169 && b === 254) return true;
  if (a === 0) return true;
  if (a >= 224) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  const devPrivate =
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127);
  if (devPrivate) return !allowPrivate;
  return false;
}

function isBlockedIpv6(ip: string, allowPrivate: boolean): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return true;
  const [a, b] = groups;
  const mapped = isV4Mapped(groups);
  if (mapped) return isBlockedIpv4(mapped, allowPrivate);
  if (groups.every((part) => part === 0)) return true;
  if (groups.slice(0, 7).every((part) => part === 0) && groups[7] === 1) return !allowPrivate;
  if ((a & 0xfe00) === 0xfc00) return !allowPrivate;
  if ((a & 0xffc0) === 0xfe80) return true;
  if ((a & 0xff00) === 0xff00) return true;
  if (a === 0x2001 && b === 0x0db8) return true;
  return false;
}

function isV4Mapped(groups: number[]): string | null {
  if (groups.slice(0, 5).every((part) => part === 0) && groups[5] === 0xffff) {
    return `${(groups[6]! >> 8) & 255}.${groups[6]! & 255}.${(groups[7]! >> 8) & 255}.${groups[7]! & 255}`;
  }
  return null;
}

function expandIpv6(ip: string): number[] | null {
  let value = ip.toLowerCase();
  const dotted = value.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    const v4 = parseIpv4Literal(dotted[2]!);
    if (!v4) return null;
    const parts = v4.split('.').map(Number);
    const hi = ((parts[0]! << 8) + parts[1]!).toString(16);
    const lo = ((parts[2]! << 8) + parts[3]!).toString(16);
    value = `${dotted[1]}${hi}:${lo}`;
  }
  if (net.isIP(value) !== 6 && !value.includes('::')) return null;
  const halves = value.split('::');
  if (halves.length > 2) return null;
  const parseSide = (side: string) => (side ? side.split(':') : []);
  const left = parseSide(halves[0] ?? '');
  const right = halves.length === 2 ? parseSide(halves[1] ?? '') : [];
  if (halves.length === 1 && left.length !== 8) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;
  const fill = halves.length === 2 ? Array(missing).fill('0') : [];
  const groups = [...left, ...fill, ...right];
  if (groups.length !== 8) return null;
  const nums = groups.map((group) => {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return Number.NaN;
    return Number.parseInt(group, 16);
  });
  if (nums.some((part) => Number.isNaN(part))) return null;
  return nums;
}

function ipv6ToString(groups: number[]): string {
  return groups.map((part) => part.toString(16)).join(':');
}

async function promiseTimeout<T>(work: Promise<T>, ms: number, code: 'dns'): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new ScanError(code, 'The hostname could not be resolved.')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
