import { describe, expect, it } from 'vitest';
import { ScanError } from '../src/server/errors';
import { isBlockedAddress, parseIpLiteral, validateScanUrl } from '../src/server/security/ssrf';

const resolvePublic = async () => ['93.184.216.34'];
const resolvePrivate = async () => ['10.1.2.3'];
const resolveMixed = async () => ['93.184.216.34', '127.0.0.1'];

describe('SSRF validator', () => {
  it('allows a public hostname that resolves to a public address', async () => {
    const url = await validateScanUrl('https://example.com/path', { resolve: resolvePublic });
    expect(url.hostname).toBe('example.com');
    expect(url.protocol).toBe('https:');
  });

  it('adds https when the scheme is omitted', async () => {
    const url = await validateScanUrl('example.com', { resolve: resolvePublic });
    expect(url.toString()).toBe('https://example.com/');
  });

  it('blocks non-http schemes, credentials, and metadata names', async () => {
    await expect(validateScanUrl('file:///etc/passwd')).rejects.toBeInstanceOf(ScanError);
    await expect(validateScanUrl('javascript:alert(1)')).rejects.toBeInstanceOf(ScanError);
    await expect(validateScanUrl('http://user:pass@example.com', { resolve: resolvePublic })).rejects.toMatchObject({
      code: 'ssrf',
    });
    await expect(validateScanUrl('http://metadata.google.internal/computeMetadata/v1/', { resolve: resolvePublic })).rejects.toMatchObject({
      code: 'ssrf',
    });
    await expect(validateScanUrl('http://localhost:9222', { resolve: resolvePublic })).rejects.toMatchObject({ code: 'ssrf' });
  });

  it('blocks loopback, private, link-local, and obfuscated IP literals', async () => {
    const blocked = [
      'http://127.0.0.1/',
      'http://127.0.1/',
      'http://2130706433/',
      'http://0x7f000001/',
      'http://0177.0.0.1/',
      'http://10.0.0.5/',
      'http://192.168.1.20/',
      'http://172.16.0.1/',
      'http://172.31.255.255/',
      'http://169.254.169.254/',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://0.0.0.0/',
      'http://100.64.1.1/',
    ];
    for (const target of blocked) {
      await expect(validateScanUrl(target), target).rejects.toMatchObject({ code: 'ssrf' });
    }
  });

  it('allows public addresses and the 172.15 range that is not RFC1918', async () => {
    await expect(validateScanUrl('http://8.8.8.8/')).resolves.toBeInstanceOf(URL);
    await expect(validateScanUrl('http://172.15.5.5/')).resolves.toBeInstanceOf(URL);
    expect(isBlockedAddress('1.1.1.1', false)).toBe(false);
  });

  it('blocks DNS answers that include a private address', async () => {
    await expect(validateScanUrl('http://rebind.test', { resolve: resolvePrivate })).rejects.toMatchObject({ code: 'ssrf' });
    await expect(validateScanUrl('http://rebind.test', { resolve: resolveMixed })).rejects.toMatchObject({ code: 'ssrf' });
  });

  it('still blocks link-local metadata when private hosts are allowed for local fixtures', async () => {
    await expect(validateScanUrl('http://127.0.0.1:4099/', { allowPrivate: true })).resolves.toBeInstanceOf(URL);
    await expect(validateScanUrl('http://169.254.169.254/', { allowPrivate: true })).rejects.toMatchObject({ code: 'ssrf' });
    await expect(validateScanUrl('http://metadata.google.internal/', { allowPrivate: true, resolve: resolvePublic })).rejects.toMatchObject({
      code: 'ssrf',
    });
  });

  it('parses obfuscated IPv4 literals', () => {
    expect(parseIpLiteral('2130706433')).toBe('127.0.0.1');
    expect(parseIpLiteral('127.1')).toBe('127.0.0.1');
    expect(parseIpLiteral('0x7f000001')).toBe('127.0.0.1');
    expect(parseIpLiteral('8.8.8.8')).toBe('8.8.8.8');
    expect(parseIpLiteral('example.com')).toBeNull();
  });
});
