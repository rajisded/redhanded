import type { ScanResult } from '../../shared/types.js';
import { escapeHtml } from './escape.js';

export function renderReportHtml(result: ScanResult): string {
  const e = escapeHtml;
  const verdict = result.primaryVerdict;
  const rows = (cells: string[]) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
  const trackerRows = result.trackers
    .map((tracker) =>
      rows([
        e(tracker.company),
        e(tracker.category),
        e(tracker.risk),
        e(tracker.phases.join(', ')),
        e(tracker.hosts.slice(0, 3).join(', ')),
        String(tracker.count),
      ]),
    )
    .join('');
  const cookieRows = result.cookies
    .filter((cookie) => cookie.phase === 'pre')
    .map((cookie) =>
      rows([
        e(cookie.name),
        e(cookie.domain),
        e(cookie.party),
        cookie.tracking ? 'yes' : 'no',
        cookie.httpOnly ? 'yes' : 'no',
        cookie.secure ? 'yes' : 'no',
        e(cookie.sameSite),
      ]),
    )
    .join('');
  const deductions = result.deductions
    .map((item) => `<li><strong>−${item.points} · ${e(item.label)}.</strong> ${e(item.detail)}</li>`)
    .join('');
  const fixes = result.fixes
    .map(
      (fix) =>
        `<article class="fix"><p class="pri">${e(fix.priority)}</p><h3>${e(fix.title)}</h3><p>${e(fix.why)}</p><p><strong>Do this.</strong> ${e(fix.action)}</p></article>`,
    )
    .join('');
  const signals = Object.entries({
    'Grievance Officer': result.dpdp.signals.grievanceOfficer,
    'Contact email': result.dpdp.signals.contactEmail,
    'Collection purposes': result.dpdp.signals.purposes,
    'Third-party sharing': result.dpdp.signals.thirdPartySharing,
    'Retention period': result.dpdp.signals.retention,
    'Withdrawal or deletion': result.dpdp.signals.withdrawal,
  })
    .map(([label, signal]) => {
      const evidence = signal.evidence ? `<span class="evidence">${e(signal.evidence)}</span>` : '';
      return `<li class="${signal.found ? 'ok' : 'miss'}"><strong>${signal.found ? 'Found' : 'Not found'}:</strong> ${e(label)} ${evidence}</li>`;
    })
    .join('');
  const fingerprints = result.fingerprint.filter((signal) => signal.phase === 'pre');
  const fp = fingerprints.length
    ? `<ul>${fingerprints.map((signal) => `<li>${e(signal.api)}${signal.strong ? ' · strong' : ''}</li>`).join('')}</ul>`
    : '<p>No fingerprinting APIs were observed before consent.</p>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Redhanded audit · ${e(result.domain)}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Iowan Old Style", Georgia, serif; color: #1c1915; background: #f6f3ec; }
    header { background: #14120f; color: #f6f3ec; padding: 28px 32px 24px; }
    header p { margin: 0; letter-spacing: 0.18em; font-family: "Avenir Next", "Segoe UI", sans-serif; font-size: 12px; }
    h1 { font-weight: 400; font-size: 40px; margin: 8px 0 0; }
    main { padding: 28px 32px 48px; }
    h2 { font-size: 22px; font-weight: 400; margin: 28px 0 8px; }
    .meta { font-family: "Avenir Next", "Segoe UI", sans-serif; font-size: 13px; color: #4d473f; }
    .banner { display: flex; justify-content: space-between; gap: 24px; border-top: 4px solid #ff3344; background: white; padding: 18px 20px; margin-top: 18px; }
    .banner.clean { border-color: #1f7a4d; }
    .grade { font-size: 72px; line-height: 0.8; }
    .score { font-family: "Avenir Next", "Segoe UI", sans-serif; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; background: white; font-family: "Avenir Next", "Segoe UI", sans-serif; font-size: 13px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e4ddd0; vertical-align: top; }
    th { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #6d655b; }
    ul { padding-left: 18px; }
    li { margin: 6px 0; }
    .fix { break-inside: avoid; background: white; padding: 12px 14px; margin: 10px 0; }
    .pri { font-family: "Avenir Next", "Segoe UI", sans-serif; letter-spacing: 0.14em; font-size: 12px; margin: 0; }
    .note { background: #fff6d8; padding: 12px 14px; font-family: "Avenir Next", "Segoe UI", sans-serif; font-size: 13px; }
    .ok strong { color: #1f7a4d; }
    .miss strong { color: #a32030; }
    .evidence { display: block; color: #5c564c; font-size: 12px; }
    footer { font-family: "Avenir Next", "Segoe UI", sans-serif; font-size: 12px; color: #6d655b; padding: 0 32px 32px; }
    @media print { body { background: white; } header, .fix, table, .banner { break-inside: avoid; } }
  </style>
</head>
<body>
  <header>
    <p>REDHANDED · PRE-CONSENT AUDIT</p>
    <h1>${e(result.domain)}</h1>
    <p class="meta" style="color:#d9d3c7;margin-top:8px">${e(result.finalUrl)} · ${e(result.scannedAt)} · ${e(result.locale)}</p>
  </header>
  <main>
    <section class="banner ${verdict.id === 'clean' ? 'clean' : ''}">
      <div>
        <h2 style="margin-top:0">${e(verdict.title)}</h2>
        <p>${e(verdict.detail)}</p>
        <p><strong>${e(result.headline)}</strong></p>
        ${result.verdicts.map((item) => `<p>${e(item.title)}</p>`).join('')}
      </div>
      <div>
        <div class="grade">${e(result.grade)}</div>
        <div class="score">${result.score} / 100</div>
      </div>
    </section>
    <h2>How the score was built</h2>
    <p class="meta">The score starts at 100. Points come off for pre-consent tracking, a Reject button that still lets tags fire, fingerprinting, tracker cookies, and missing privacy-notice signals.</p>
    <ul>${deductions || '<li>No deductions.</li>'}</ul>
    <h2>Trackers</h2>
    <table>
      <thead><tr><th>Company</th><th>Category</th><th>Risk</th><th>Phases</th><th>Hosts</th><th>Hits</th></tr></thead>
      <tbody>${trackerRows || '<tr><td colspan="6">No tracker hosts matched.</td></tr>'}</tbody>
    </table>
    <h2>Cookies before consent</h2>
    <table>
      <thead><tr><th>Name</th><th>Domain</th><th>Party</th><th>Tracking</th><th>HttpOnly</th><th>Secure</th><th>SameSite</th></tr></thead>
      <tbody>${cookieRows || '<tr><td colspan="7">No cookies before consent.</td></tr>'}</tbody>
    </table>
    <h2>Fingerprinting before consent</h2>
    ${fp}
    <h2>DPDP notice signals</h2>
    <p class="note">${e(result.dpdp.disclaimer)}</p>
    <p class="meta">${result.dpdp.policyUrl ? `Policy: ${e(result.dpdp.policyUrl)}` : 'No privacy policy link found.'}</p>
    <ul>${signals}</ul>
    <h2>Fix list</h2>
    ${fixes}
    <h2>Method</h2>
    <p class="meta">A fresh incognito browser loaded the page as a first-time visitor with locale en-IN and timezone Asia/Kolkata. Cookies, storage, network calls, and fingerprinting APIs were recorded before any click. Reject and Accept were each tested in a new context when a banner exposed them. Tracker names come from Redhanded’s bundled host list. Banners that only appear for EU IP addresses will not show up on this visit.</p>
  </main>
  <footer>Redhanded · practical technical guidance, not legal advice · ${e(result.domain)}</footer>
</body>
</html>`;
}
