import { readFile, writeFile } from 'node:fs/promises';
import { closeBrowser } from '../server/scan/browser.js';
import { runScan } from '../server/scan/runScan.js';
import { ScanError } from '../server/errors.js';
import type { ScanResult } from '../shared/types.js';

interface Row {
  rank: number;
  url: string;
  domain: string;
  score: number | null;
  grade: string;
  verdict: string;
  preConsentTrackers: number;
  preConsentCookies: number;
  fingerprintSignals: number;
  brokenReject: boolean;
  banner: boolean;
  policy: boolean;
  error: string;
}

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run batch -- urls.txt');
  process.exit(1);
}

const raw = await readFile(file, 'utf8');
const urls = raw
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'));

if (!urls.length) {
  console.error('No URLs found. Add one public URL per line.');
  process.exit(1);
}

const allowPrivate = process.env.REDHANDED_ALLOW_PRIVATE === '1';
const full: ScanResult[] = [];
const failures: Array<{ url: string; error: string }> = [];

console.log(`REDHANDED batch · ${urls.length} URL${urls.length === 1 ? '' : 's'}`);

for (const url of urls) {
  process.stdout.write(`→ ${url}\n`);
  try {
    const result = await runScan(url, {
      allowPrivate,
      onProgress: (stage, message) => process.stdout.write(`  ${stage}: ${message}\n`),
    });
    full.push(result);
    process.stdout.write(`  ${result.grade} ${result.score} · ${result.primaryVerdict.title}\n`);
  } catch (error) {
    const message = error instanceof ScanError ? error.message : 'The audit failed.';
    failures.push({ url, error: message });
    process.stdout.write(`  failed: ${message}\n`);
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
}

await closeBrowser();

const ranked = [...full].sort((a, b) => a.score - b.score || b.counts.preConsentTrackers - a.counts.preConsentTrackers);
const rows: Row[] = ranked.map((result, index) => ({
  rank: index + 1,
  url: result.finalUrl || result.inputUrl,
  domain: result.domain,
  score: result.score,
  grade: result.grade,
  verdict: result.primaryVerdict.title,
  preConsentTrackers: result.counts.preConsentTrackers,
  preConsentCookies: result.counts.preConsentCookies,
  fingerprintSignals: result.counts.fingerprintSignals,
  brokenReject: result.verdicts.some((verdict) => verdict.id === 'broken-reject'),
  banner: result.consent.detected,
  policy: Boolean(result.dpdp.policyUrl),
  error: '',
}));
for (const failure of failures) {
  rows.push({
    rank: rows.length + 1,
    url: failure.url,
    domain: failure.url,
    score: null,
    grade: '-',
    verdict: 'Failed',
    preConsentTrackers: 0,
    preConsentCookies: 0,
    fingerprintSignals: 0,
    brokenReject: false,
    banner: false,
    policy: false,
    error: failure.error,
  });
}

const tracked = full.filter((result) => result.verdicts.some((verdict) => verdict.id === 'red-handed')).length;
const broken = full.filter((result) => result.verdicts.some((verdict) => verdict.id === 'broken-reject')).length;
const pct = full.length ? Math.round((tracked / full.length) * 100) : 0;
const summary = {
  generatedAt: new Date().toISOString(),
  scanned: full.length,
  failed: failures.length,
  trackedBeforeConsent: tracked,
  trackedBeforeConsentPct: pct,
  brokenReject: broken,
  medianScore: median(full.map((result) => result.score)),
  headline: `Scanned ${full.length} site${full.length === 1 ? '' : 's'} — ${pct}% tracked visitors before consent`,
};

const payload = { summary, leaderboard: rows, results: full };
await writeFile('redhanded-leaderboard.json', JSON.stringify(payload, null, 2));
await writeFile('redhanded-leaderboard.csv', toCsv(rows));
await writeFile('redhanded-leaderboard.md', toMarkdown(summary.headline, rows, summary));

console.log('');
console.log(summary.headline);
console.log(`Broken Reject on ${broken} of ${full.length}. Median score ${summary.medianScore ?? 'n/a'}.`);
console.log('Wrote redhanded-leaderboard.json, redhanded-leaderboard.csv, and redhanded-leaderboard.md');

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
  return sorted[mid]!;
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(items: Row[]): string {
  const header = ['rank', 'domain', 'url', 'score', 'grade', 'verdict', 'pre_consent_trackers', 'pre_consent_cookies', 'fingerprint_signals', 'broken_reject', 'banner', 'policy', 'error'];
  const lines = items.map((row) =>
    [row.rank, row.domain, row.url, row.score ?? '', row.grade, row.verdict, row.preConsentTrackers, row.preConsentCookies, row.fingerprintSignals, row.brokenReject ? 'yes' : 'no', row.banner ? 'yes' : 'no', row.policy ? 'yes' : 'no', row.error].map(csvCell).join(','),
  );
  return [header.join(','), ...lines].join('\n') + '\n';
}

function toMarkdown(
  headline: string,
  items: Row[],
  summary: { failed: number; brokenReject: number; medianScore: number | null },
): string {
  const table = [
    '| Rank | Grade | Score | Domain | Pre-consent trackers | Cookies | Broken Reject |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...items.map(
      (row) =>
        `| ${row.rank} | ${row.grade} | ${row.score ?? '—'} | ${row.domain} | ${row.preConsentTrackers} | ${row.preConsentCookies} | ${row.brokenReject ? 'yes' : 'no'} |`,
    ),
  ];
  return `# Redhanded leaderboard

${headline}

Failed: ${summary.failed}. Broken Reject: ${summary.brokenReject}. Median score: ${summary.medianScore ?? 'n/a'}.

Ranked worst score first.

${table.join('\n')}
`;
}
