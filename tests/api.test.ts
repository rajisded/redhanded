import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/server/app';
import { createRateLimiter } from '../src/server/security/rateLimit';

describe('scan API guards', () => {
  it('reports health', async () => {
    const app = await buildApp();
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true });
    await app.close();
  });

  it('rejects private and non-http targets before a browser opens', async () => {
    const app = await buildApp();
    const cases = ['http://127.0.0.1/admin', 'http://169.254.169.254/', 'file:///etc/passwd', 'http://localhost', 'http://10.0.0.8/'];
    for (const url of cases) {
      const response = await app.inject({ method: 'POST', url: '/api/scans', payload: { url } });
      expect(response.statusCode, url).toBe(400);
      expect(response.json().error).toMatch(/public|private|local|metadata|http/i);
    }
    await app.close();
  });

  it('rate limits repeated keys inside the window', () => {
    const limiter = createRateLimiter({ windowMs: 10_000, max: 2 });
    expect(limiter.check('a', 1_000).ok).toBe(true);
    expect(limiter.check('a', 1_100).ok).toBe(true);
    const blocked = limiter.check('a', 1_200);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect(limiter.check('b', 1_200).ok).toBe(true);
  });
});
