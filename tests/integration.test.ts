import { createServer, type Server } from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import { FIXTURE_PAGE, FIXTURE_PRIVACY } from '../src/server/fixture/html';
import { renderCardHtml } from '../src/server/report/card';
import { renderReportHtml } from '../src/server/report/htmlReport';
import { renderCardPng, renderPdf } from '../src/server/report/render';
import { closeBrowser } from '../src/server/scan/browser';
import { runScan } from '../src/server/scan/runScan';

let server: Server;
let port = 0;

function startFixture(): Promise<void> {
  server = createServer((request, response) => {
    if ((request.url || '').startsWith('/privacy')) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(FIXTURE_PRIVACY);
      return;
    }
    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'set-cookie': 'rh_session=1; HttpOnly; SameSite=Lax; Path=/',
    });
    response.end(FIXTURE_PAGE);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      port = typeof address === 'object' && address ? address.port : 0;
      resolve();
    });
  });
}

describe('scanner integration', () => {
  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await closeBrowser();
  });

  it('catches pre-consent tracking, a broken reject, and the policy gaps', async () => {
    await startFixture();
    const result = await runScan(`http://127.0.0.1:${port}/`, { allowPrivate: true, id: 'fixture' });

    expect(result.primaryVerdict.id).toBe('red-handed');
    expect(result.primaryVerdict.title).toContain('Caught Red-Handed');
    expect(result.verdicts.map((verdict) => verdict.id)).toContain('broken-reject');
    expect(result.grade).toBe('F');
    expect(result.score).toBeLessThan(60);
    expect(result.score).toBe(Math.max(0, 100 - result.deductions.reduce((sum, item) => sum + item.points, 0)));

    const companies = result.trackers.map((tracker) => tracker.company);
    expect(companies).toContain('Google Analytics');
    expect(companies).toContain('Google Tag Manager');
    expect(companies).toContain('Meta Pixel');
    expect(companies).toContain('Hotjar');
    expect(result.trackers.find((tracker) => tracker.company === 'Google Analytics')?.phases).toContain('pre');
    expect(result.trackers.find((tracker) => tracker.company === 'Meta Pixel')?.afterReject).toBe(true);
    expect(result.trackers.find((tracker) => tracker.company === 'Hotjar')?.phases).toContain('accept');

    expect(result.cookies.map((cookie) => cookie.name)).toEqual(expect.arrayContaining(['_ga', '_fbp', 'rh_session']));
    expect(result.cookies.find((cookie) => cookie.name === 'rh_session')?.httpOnly).toBe(true);
    expect(result.storage.map((item) => item.key)).toContain('ajs_anonymous_id');
    expect(result.fingerprint.some((signal) => signal.api === 'canvas.toDataURL' && signal.strong && signal.phase === 'pre')).toBe(true);

    expect(result.consent.detected).toBe(true);
    expect(result.consent.rejectClicked).toBe(true);
    expect(result.consent.acceptClicked).toBe(true);
    expect(result.headline).toMatch(/trackers? & \d+ cookies? fired before you clicked Accept/);

    expect(result.dpdp.policyUrl).toContain('/privacy');
    expect(result.dpdp.fetched).toBe(true);
    expect(result.dpdp.signals.grievanceOfficer.found).toBe(true);
    expect(result.dpdp.signals.purposes.found).toBe(true);
    expect(result.dpdp.signals.thirdPartySharing.found).toBe(true);
    expect(result.dpdp.signals.withdrawal.found).toBe(true);
    expect(result.dpdp.signals.retention.found).toBe(false);
    expect(result.dpdp.disclaimer).toMatch(/not legal advice/i);
    expect(result.fixes.some((fix) => fix.priority === 'P0')).toBe(true);

    const html = renderReportHtml(result);
    expect(html).toContain('not legal advice');
    expect(html).toContain('127.0.0.1');
    expect(html).not.toContain('<script>alert');

    const pdf = await renderPdf(html);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    const png = await renderCardPng(renderCardHtml(result));
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.byteLength).toBeGreaterThan(1000);
  });
});
