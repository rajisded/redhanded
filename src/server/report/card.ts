import type { ScanResult } from '../../shared/types.js';
import { escapeHtml } from './escape.js';

export function renderCardHtml(result: ScanResult): string {
  const tone =
    result.primaryVerdict.id === 'clean' ? '#7dcea0' : result.primaryVerdict.id === 'low-risk' ? '#e6b15a' : '#ff3344';
  const e = escapeHtml;
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Instrument+Serif&family=Outfit:wght@400;500&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #090a0c; color: #ebe6dc; }
    body { font-family: Outfit, "Segoe UI", sans-serif; position: relative; }
    .rule { position: absolute; left: 0; right: 0; top: 0; height: 8px; background: ${tone}; }
    .wrap { height: 630px; padding: 54px 64px 48px; display: flex; flex-direction: column; justify-content: space-between; }
    .kicker { display: flex; justify-content: space-between; letter-spacing: 0.22em; font-size: 14px; color: #b7b1a6; }
    .row { display: flex; justify-content: space-between; gap: 32px; align-items: flex-end; }
    h1 { font-family: "Instrument Serif", Georgia, serif; font-weight: 400; font-size: 64px; line-height: 0.95; margin: 12px 0 0; max-width: 760px; }
    .domain { font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 22px; color: #b7b1a6; }
    .counts { margin-top: 22px; font-size: 22px; }
    .grade { width: 210px; text-align: center; }
    .letter { font-family: "Instrument Serif", Georgia, serif; font-size: 168px; line-height: 0.8; color: ${tone}; }
    .score { margin-top: 10px; letter-spacing: 0.14em; color: #b7b1a6; }
    footer { display: flex; justify-content: space-between; color: #7d776e; font-size: 16px; letter-spacing: 0.08em; }
  </style>
</head>
<body>
  <div class="rule"></div>
  <div class="wrap">
    <div class="kicker"><span>REDHANDED</span><span>PRE-CONSENT AUDIT</span></div>
    <div class="row">
      <div>
        <div class="domain">${e(result.domain)}</div>
        <h1>${e(result.primaryVerdict.title.replace(': ', ':\n')).split('\n')[0]}</h1>
        <div class="counts">${e(result.headline)}</div>
      </div>
      <div class="grade">
        <div class="letter">${e(result.grade)}</div>
        <div class="score">${result.score} / 100</div>
      </div>
    </div>
    <footer><span>FIRST VISIT · BEFORE ACCEPT</span><span>NOT LEGAL ADVICE</span></footer>
  </div>
</body>
</html>`;
}
