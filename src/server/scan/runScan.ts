import { domainToUnicode } from 'node:url';
import type { Cookie, Page, Request as PlaywrightRequest } from 'playwright';
import type {
  CookieRecord,
  FingerprintSignal,
  Phase,
  PhaseSummary,
  RequestRecord,
  ScanResult,
  StorageRecord,
  TimelineEvent,
  TrackerHit,
  TrackerRef,
} from '../../shared/types.js';
import { DPDP_DISCLAIMER } from '../../shared/types.js';
import { analyzePolicyText, findPolicyLink, type PolicyLink } from '../dpdp/check.js';
import { fetchPolicyText } from '../dpdp/fetchPolicy.js';
import { ScanError } from '../errors.js';
import { buildFixes } from '../scoring/fixes.js';
import type { FindingsInput } from '../scoring/findings.js';
import { isStrongApi, scoreFindings } from '../scoring/score.js';
import { sameParty } from '../security/domain.js';
import { validateScanUrl } from '../security/ssrf.js';
import { matchTracker } from '../trackers/matcher.js';
import { AUDIT_USER_AGENT, getBrowser } from './browser.js';
import { clickMarked, collectLinks, inspectConsent, type ConsentInspection } from './consent.js';
import { isTrackingCookie } from './cookies.js';
import { FINGERPRINT_SOURCE } from './fingerprintScript.js';
import { cachedResolver, requestDecision } from './guard.js';
import { inPage } from './inPage.js';

export interface ScanOptions {
  id?: string;
  allowPrivate?: boolean;
  timeoutMs?: number;
  onProgress?: (stage: string, message: string) => void;
}

interface RawRequest {
  url: string;
  method: string;
  resourceType: string;
  startedAt: number;
}

interface Dump {
  fp: Array<{ api: string; detail: string; ts: number }>;
  storage: Array<{ area: 'local' | 'session'; key: string; valuePreview: string; length: number }>;
}

interface PhaseData {
  phase: Phase;
  finalUrl: string;
  pageHost: string;
  requests: RequestRecord[];
  cookies: CookieRecord[];
  newCookies: CookieRecord[];
  storage: StorageRecord[];
  fingerprint: FingerprintSignal[];
  consent: ConsentInspection;
  policyLinks: PolicyLink[];
  clicked: boolean;
}

export async function runScan(rawUrl: string, options: ScanOptions = {}): Promise<ScanResult> {
  const started = Date.now();
  const deadline = started + (options.timeoutMs ?? 85_000);
  const progress = (stage: string, message: string) => options.onProgress?.(stage, message);
  const allowPrivate = options.allowPrivate === true;

  progress('validate', 'Checking the URL is public');
  const target = await validateScanUrl(rawUrl, { allowPrivate });
  ensureTime(deadline);

  progress('browser', 'Opening a fresh incognito window');
  progress('pre', 'Loading as a first-time visitor');
  const resolve = cachedResolver();
  const pre = await capturePhase({
    target: target.toString(),
    phase: 'pre',
    action: null,
    allowPrivate,
    resolve,
    deadline,
  });

  const banner = pre.consent;
  progress(
    'consent',
    banner.detected ? `Banner detected${banner.cmp ? ` (${banner.cmp})` : ''}` : 'No consent banner found',
  );

  let rejectPhase: PhaseData | null = null;
  let acceptPhase: PhaseData | null = null;

  if (banner.detected && banner.hasReject) {
    progress('reject', 'Testing Reject in a fresh session');
    ensureTime(deadline);
    rejectPhase = await capturePhase({
      target: target.toString(),
      phase: 'reject',
      action: 'reject',
      allowPrivate,
      resolve,
      deadline,
    });
  } else {
    progress('reject', banner.detected ? 'No Reject control to test' : 'Skipped — no banner');
  }

  if (banner.detected && banner.hasAccept) {
    progress('accept', 'Testing Accept in a fresh session');
    ensureTime(deadline);
    acceptPhase = await capturePhase({
      target: target.toString(),
      phase: 'accept',
      action: 'accept',
      allowPrivate,
      resolve,
      deadline,
    });
  } else {
    progress('accept', banner.detected ? 'No Accept control to test' : 'Skipped — no banner');
  }

  progress('policy', 'Reading the privacy policy');
  const policyUrl = findPolicyLink(pre.policyLinks, pre.finalUrl || target.toString());
  const dpdp = await readPolicy(policyUrl, allowPrivate);

  progress('score', 'Scoring and writing the fix list');
  return assemble({
    id: options.id ?? '',
    inputUrl: target.toString(),
    started,
    pre,
    rejectPhase,
    acceptPhase,
    dpdp,
    policyUrl,
  });
}

async function capturePhase(input: {
  target: string;
  phase: Phase;
  action: 'accept' | 'reject' | null;
  allowPrivate: boolean;
  resolve: ReturnType<typeof cachedResolver>;
  deadline: number;
}): Promise<PhaseData> {
  ensureTime(input.deadline);
  const browser = await getBrowser();
  const context = await browser.newContext({
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    viewport: { width: 1366, height: 900 },
    userAgent: AUDIT_USER_AGENT,
    serviceWorkers: 'block',
    colorScheme: 'light',
  });
  const raw: RawRequest[] = [];
  const phaseStarted = Date.now();
  try {
    await context.addInitScript({ content: FINGERPRINT_SOURCE });
    const page = await context.newPage();
    await page.route('**/*', async (route) => {
      noteRequest(route.request(), raw);
      const decision = await requestDecision(route.request().url(), input.allowPrivate, input.resolve);
      if (decision === 'block') {
        await route.abort('blockedbyclient').catch(() => undefined);
        return;
      }
      await route.continue().catch(() => undefined);
    });

    try {
      await page.goto(input.target, { waitUntil: 'domcontentloaded', timeout: 22_000 });
    } catch (error) {
      throw friendlyNavError(error);
    }
    await settle(page, 3200);

    let clickAt: number | null = null;
    let clicked = false;
    let cookiesBefore: Cookie[] = [];
    const consent = await inspectConsent(page, input.action ?? 'detect');
    if (input.action) {
      cookiesBefore = await context.cookies();
      if (consent.marked) {
        clickAt = Date.now();
        clicked = await clickMarked(page);
        await settle(page, 2400);
      }
    }

    const cookiesAfter = await context.cookies();
    const dump = await dumpPage(page);
    const policyLinks = input.action ? [] : await collectLinks(page);
    const finalUrl = page.url();
    const pageHost = safeHost(finalUrl) || safeHost(input.target);
    const requests = raw
      .filter((request) => request.resourceType !== 'websocket')
      .slice(0, 700)
      .map((request) => toRequestRecord(request, input.phase, pageHost, phaseStarted, clickAt));
    const cookies = cookiesAfter.map((cookie) => mapCookie(cookie, pageHost, input.phase));
    const beforeKeys = new Set(cookiesBefore.map(cookieKey));
    const newCookies = input.action
      ? cookies.filter((cookie) => !beforeKeys.has(`${cookie.name}|${cookie.domain}|${cookie.path}`))
      : cookies;

    return {
      phase: input.phase,
      finalUrl,
      pageHost,
      requests,
      cookies,
      newCookies,
      storage: dump.storage.map((item) => ({ ...item, phase: input.phase })),
      fingerprint: dump.fp.map((signal) => ({
        api: signal.api,
        detail: signal.detail,
        phase: input.phase,
        strong: isStrongApi(signal.api),
        afterConsentClick: clickAt !== null && signal.ts >= clickAt - 50,
      })),
      consent,
      policyLinks,
      clicked,
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

function noteRequest(request: PlaywrightRequest, raw: RawRequest[]) {
  const url = request.url();
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('chrome')) return;
  if (raw.length >= 800) return;
  raw.push({
    url,
    method: request.method(),
    resourceType: request.resourceType(),
    startedAt: Date.now(),
  });
}

function toRequestRecord(
  request: RawRequest,
  phase: Phase,
  pageHost: string,
  phaseStarted: number,
  clickAt: number | null,
): RequestRecord {
  const host = safeHost(request.url);
  const tracker = matchTracker(request.url);
  return {
    url: shortenUrl(request.url),
    host,
    method: request.method,
    resourceType: request.resourceType,
    party: host && sameParty(pageHost, host) ? 'first' : 'third',
    phase,
    offsetMs: Math.max(0, request.startedAt - phaseStarted),
    afterConsentClick: clickAt !== null && request.startedAt >= clickAt - 30,
    tracker: tracker
      ? { id: tracker.id, company: tracker.company, category: tracker.category, risk: tracker.risk }
      : null,
  };
}

const dumpPageFn = inPage<() => Dump>(
  [],
  `const readStore = (area, store) => {
    const items = [];
    try {
      const limit = Math.min(store.length, 80);
      for (let index = 0; index < limit; index += 1) {
        const key = store.key(index);
        if (!key) continue;
        const value = store.getItem(key) || '';
        items.push({
          area: area,
          key: key.slice(0, 120),
          length: value.length,
          valuePreview: value.replace(/\\s+/g, ' ').slice(0, 80),
        });
      }
    } catch (error) {
      return items;
    }
    return items;
  };
  return {
    fp: window.__rhFp || [],
    storage: readStore('local', localStorage).concat(readStore('session', sessionStorage)),
  };`,
);

async function dumpPage(page: Page): Promise<Dump> {
  try {
    return await page.evaluate(dumpPageFn);
  } catch {
    return { fp: [], storage: [] };
  }
}

async function settle(page: Page, ms: number) {
  await Promise.race([
    page.waitForLoadState('networkidle', { timeout: ms }).catch(() => undefined),
    delay(ms),
  ]);
  await delay(450);
}

async function readPolicy(policyUrl: string | null, allowPrivate: boolean) {
  const empty = {
    policyUrl,
    fetched: false,
    fetchError: null as string | null,
    signals: {
      grievanceOfficer: { found: false },
      contactEmail: { found: false },
      purposes: { found: false },
      thirdPartySharing: { found: false },
      retention: { found: false },
      withdrawal: { found: false },
    },
    disclaimer: DPDP_DISCLAIMER,
  };
  if (!policyUrl) return empty;
  try {
    const loaded = await fetchPolicyText(policyUrl, allowPrivate);
    return {
      ...empty,
      policyUrl: loaded.finalUrl,
      fetched: true,
      signals: analyzePolicyText(loaded.text),
    };
  } catch (error) {
    return {
      ...empty,
      fetchError: error instanceof ScanError ? error.message : 'The privacy policy could not be read.',
    };
  }
}

function assemble(input: {
  id: string;
  inputUrl: string;
  started: number;
  pre: PhaseData;
  rejectPhase: PhaseData | null;
  acceptPhase: PhaseData | null;
  dpdp: ScanResult['dpdp'];
  policyUrl: string | null;
}): ScanResult {
  const preTrackers = uniqueTrackers(input.pre.requests, () => true);
  const rejectAfter = input.rejectPhase
    ? uniqueTrackers(input.rejectPhase.requests, (request) => request.afterConsentClick && request.tracker?.risk !== 'none')
    : [];
  const rejectSerious = rejectAfter.filter((tracker) => tracker.risk === 'high' || tracker.risk === 'medium');
  const trackingCookies = input.pre.cookies.filter((cookie) => cookie.tracking);
  const thirdPartyCookies = input.pre.cookies.filter((cookie) => cookie.party === 'third' && !cookie.tracking);
  const strongPre = input.pre.fingerprint.some((signal) => signal.strong);
  const weakPre = input.pre.fingerprint.some((signal) => !signal.strong);
  const rejectFp = input.rejectPhase?.fingerprint.some((signal) => signal.strong && signal.afterConsentClick) ?? false;
  const rejectNewTracking = input.rejectPhase?.newCookies.some((cookie) => cookie.tracking) ?? false;
  const brokenReject = Boolean(input.rejectPhase && input.rejectPhase.clicked && (rejectSerious.length > 0 || rejectFp || rejectNewTracking));

  const findings: FindingsInput = {
    preTrackers: preTrackers.filter((tracker) => tracker.risk !== 'none'),
    rejectTrackers: rejectSerious,
    strongFingerprint: strongPre,
    weakFingerprint: weakPre,
    fingerprintApis: input.pre.fingerprint.map((signal) => signal.api),
    trackingCookies: trackingCookies.length,
    thirdPartyCookies: thirdPartyCookies.length,
    bannerDetected: input.pre.consent.detected,
    hasAccept: input.pre.consent.hasAccept,
    hasReject: input.pre.consent.hasReject,
    rejectClicked: Boolean(input.rejectPhase?.clicked),
    brokenReject,
    policyFound: Boolean(input.policyUrl),
    policyFetched: input.dpdp.fetched,
    policyError: input.dpdp.fetchError,
    dpdp: {
      grievanceOfficer: input.dpdp.signals.grievanceOfficer.found,
      contactEmail: input.dpdp.signals.contactEmail.found,
      purposes: input.dpdp.signals.purposes.found,
      thirdPartySharing: input.dpdp.signals.thirdPartySharing.found,
      retention: input.dpdp.signals.retention.found,
      withdrawal: input.dpdp.signals.withdrawal.found,
    },
  };

  const scored = scoreFindings(findings);
  const fixes = buildFixes(findings);
  const trackers = mergeHits(input.pre, input.rejectPhase, input.acceptPhase);
  const acceptAfter = input.acceptPhase
    ? uniqueTrackers(input.acceptPhase.requests, (request) => request.afterConsentClick && request.tracker?.risk !== 'none')
    : [];
  const visiblePre = preTrackers.filter((tracker) => tracker.risk !== 'none');
  const domain = domainToUnicode(safeHost(input.pre.finalUrl) || safeHost(input.inputUrl));
  const notes = consentNotes(input.pre.consent, input.rejectPhase, input.acceptPhase);

  const requests = dedupeRequests([
    ...input.pre.requests.filter(keepRequest),
    ...(input.rejectPhase?.requests.filter((request) => request.afterConsentClick && keepRequest(request)) ?? []),
    ...(input.acceptPhase?.requests.filter((request) => request.afterConsentClick && keepRequest(request)) ?? []),
  ]).slice(0, 400);

  return {
    id: input.id,
    inputUrl: input.inputUrl,
    finalUrl: input.pre.finalUrl || input.inputUrl,
    domain,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - input.started,
    locale: 'en-IN · Asia/Kolkata',
    score: scored.score,
    grade: scored.grade,
    verdicts: scored.verdicts,
    primaryVerdict: scored.primaryVerdict,
    counts: {
      preConsentTrackers: visiblePre.length,
      preConsentCookies: input.pre.cookies.length,
      preConsentTrackingCookies: trackingCookies.length,
      fingerprintSignals: input.pre.fingerprint.length,
      rejectTrackers: rejectSerious.length,
      acceptTrackers: acceptAfter.length,
    },
    headline: headline(visiblePre.length, input.pre.cookies.length),
    phases: {
      pre: summarize('pre', input.pre, false),
      reject: input.rejectPhase ? summarize('reject', input.rejectPhase, true) : null,
      accept: input.acceptPhase ? summarize('accept', input.acceptPhase, true) : null,
    },
    cookies: [
      ...input.pre.cookies,
      ...(input.rejectPhase?.newCookies ?? []),
      ...(input.acceptPhase?.newCookies ?? []),
    ].slice(0, 200),
    storage: [
      ...input.pre.storage,
      ...(input.rejectPhase?.storage ?? []),
      ...(input.acceptPhase?.storage ?? []),
    ].slice(0, 120),
    requests,
    trackers,
    otherThirdParties: otherHosts(input.pre.requests),
    fingerprint: [
      ...input.pre.fingerprint,
      ...(input.rejectPhase?.fingerprint.filter((signal) => signal.afterConsentClick) ?? []),
      ...(input.acceptPhase?.fingerprint.filter((signal) => signal.afterConsentClick) ?? []),
    ],
    consent: {
      detected: input.pre.consent.detected,
      cmp: input.pre.consent.cmp,
      hasAccept: input.pre.consent.hasAccept,
      hasReject: input.pre.consent.hasReject,
      acceptClicked: Boolean(input.acceptPhase?.clicked),
      rejectClicked: Boolean(input.rejectPhase?.clicked),
      acceptLabel: input.pre.consent.acceptLabel,
      rejectLabel: input.pre.consent.rejectLabel,
      notes,
    },
    dpdp: input.dpdp,
    deductions: scored.deductions,
    fixes,
  };
}

function summarize(phase: Phase, data: PhaseData, onlyAfterClick: boolean): PhaseSummary {
  const requests = data.requests.filter((request) => (onlyAfterClick ? request.afterConsentClick : true));
  const trackers = uniqueTrackers(requests, (request) => request.tracker?.risk !== 'none');
  const cookies = onlyAfterClick ? data.newCookies : data.cookies;
  const fingerprint = data.fingerprint.filter((signal) => (onlyAfterClick ? signal.afterConsentClick : true));
  const events: TimelineEvent[] = [];
  for (const tracker of trackers) {
    events.push({
      phase,
      kind: 'tracker',
      label: tracker.company,
      meta: tracker.category,
      category: tracker.category,
    });
  }
  for (const cookie of cookies.slice(0, 10)) {
    events.push({
      phase,
      kind: 'cookie',
      label: cookie.name,
      meta: `${cookie.party}-party${cookie.tracking ? ' · tracking' : ''}${cookie.httpOnly ? ' · httpOnly' : ''}`,
      category: 'Cookie',
    });
  }
  for (const signal of fingerprint) {
    events.push({
      phase,
      kind: 'fingerprint',
      label: signal.api,
      meta: signal.strong ? 'strong signal' : 'device probe',
      category: 'Fingerprint',
    });
  }
  const storage = onlyAfterClick ? [] : data.storage.slice(0, 8);
  for (const item of storage) {
    events.push({
      phase,
      kind: 'storage',
      label: item.key,
      meta: item.area === 'local' ? 'localStorage' : 'sessionStorage',
      category: 'Storage',
    });
  }
  return {
    trackerCount: trackers.length,
    cookieCount: cookies.length,
    fingerprintCount: fingerprint.length,
    events: events.slice(0, 40),
  };
}

function mergeHits(pre: PhaseData, rejectPhase: PhaseData | null, acceptPhase: PhaseData | null): TrackerHit[] {
  const map = new Map<string, TrackerHit>();
  const add = (data: PhaseData, onlyAfter: boolean) => {
    for (const request of data.requests) {
      if (!request.tracker) continue;
      if (onlyAfter && !request.afterConsentClick) continue;
      const key = `${request.tracker.company}|${request.tracker.category}`;
      const current = map.get(key) ?? {
        id: request.tracker.id,
        company: request.tracker.company,
        category: request.tracker.category,
        risk: request.tracker.risk,
        phases: [],
        hosts: [],
        sampleUrls: [],
        count: 0,
        afterReject: false,
      };
      current.count += 1;
      if (!current.phases.includes(data.phase)) current.phases.push(data.phase);
      if (request.host && !current.hosts.includes(request.host)) current.hosts.push(request.host);
      if (current.sampleUrls.length < 3) current.sampleUrls.push(request.url);
      if (data.phase === 'reject' && request.afterConsentClick) current.afterReject = true;
      map.set(key, current);
    }
  };
  add(pre, false);
  if (rejectPhase) add(rejectPhase, true);
  if (acceptPhase) add(acceptPhase, true);
  const rank = { high: 0, medium: 1, low: 2, none: 3 };
  return [...map.values()].sort((a, b) => rank[a.risk] - rank[b.risk] || b.count - a.count);
}

function uniqueTrackers(requests: RequestRecord[], predicate: (request: RequestRecord) => boolean): TrackerRef[] {
  const map = new Map<string, TrackerRef>();
  for (const request of requests) {
    if (!predicate(request) || !request.tracker || request.tracker.risk === 'none') continue;
    map.set(`${request.tracker.company}|${request.tracker.category}`, request.tracker);
  }
  return [...map.values()];
}

function otherHosts(requests: RequestRecord[]): string[] {
  const hosts = new Set<string>();
  for (const request of requests) {
    if (request.party === 'third' && !request.tracker && request.host) hosts.add(request.host);
  }
  return [...hosts].slice(0, 24);
}

function keepRequest(request: RequestRecord): boolean {
  return Boolean(request.tracker) || request.party === 'third';
}

function dedupeRequests(requests: RequestRecord[]): RequestRecord[] {
  const seen = new Set<string>();
  const kept: RequestRecord[] = [];
  for (const request of requests) {
    const key = `${request.phase}|${request.url}|${request.afterConsentClick}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(request);
  }
  return kept;
}

function consentNotes(
  consent: ConsentInspection,
  rejectPhase: PhaseData | null,
  acceptPhase: PhaseData | null,
): string[] {
  const notes: string[] = [];
  if (consent.detected && consent.cmp) notes.push(`CMP signature: ${consent.cmp}.`);
  if (consent.detected && !consent.cmp) notes.push('Custom banner matched by button text.');
  if (consent.rejectLabel) notes.push(`Reject control: “${consent.rejectLabel}”.`);
  if (consent.acceptLabel) notes.push(`Accept control: “${consent.acceptLabel}”.`);
  if (consent.detected && consent.hasReject && rejectPhase && !rejectPhase.clicked) {
    notes.push('Reject was visible but the click did not succeed.');
  }
  if (consent.detected && consent.hasAccept && acceptPhase && !acceptPhase.clicked) {
    notes.push('Accept was visible but the click did not succeed.');
  }
  if (!consent.detected) notes.push('No banner was visible on an India-locale first visit. Geo-gated EU banners will not appear here.');
  return notes;
}

function mapCookie(cookie: Cookie, pageHost: string, phase: Phase): CookieRecord {
  const host = cookie.domain.replace(/^\./, '');
  return {
    name: cookie.name,
    domain: cookie.domain,
    path: cookie.path,
    expires: cookie.expires,
    httpOnly: cookie.httpOnly,
    secure: cookie.secure,
    sameSite: cookie.sameSite,
    party: sameParty(pageHost, host) ? 'first' : 'third',
    tracking: isTrackingCookie(cookie.name),
    phase,
  };
}

function cookieKey(cookie: Cookie): string {
  return `${cookie.name}|${cookie.domain}|${cookie.path}`;
}

function headline(trackers: number, cookies: number): string {
  const trackerLabel = `${trackers} tracker${trackers === 1 ? '' : 's'}`;
  const cookieLabel = `${cookies} cookie${cookies === 1 ? '' : 's'}`;
  return `${trackerLabel} & ${cookieLabel} fired before you clicked Accept`;
}

function shortenUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.search.length > 60) url.search = `${url.search.slice(0, 60)}…`;
    const text = url.toString();
    return text.length > 200 ? `${text.slice(0, 200)}…` : text;
  } catch {
    return value.slice(0, 200);
  }
}

function safeHost(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return '';
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function friendlyNavError(error: unknown): ScanError {
  const message = error instanceof Error ? error.message : String(error);
  if (/timeout/i.test(message)) return new ScanError('timeout', 'The site took too long to respond.');
  if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND/i.test(message)) return new ScanError('dns', 'The hostname could not be resolved.');
  if (/ERR_CERT|SSL|certificate/i.test(message)) return new ScanError('tls', 'The site certificate could not be trusted.');
  if (/ERR_CONNECTION|ECONNREFUSED|ECONNRESET/i.test(message)) return new ScanError('network', 'Could not connect to the site.');
  return new ScanError('navigation', 'Could not load the page.');
}

function ensureTime(deadline: number) {
  if (Date.now() > deadline) throw new ScanError('timeout', 'The audit timed out before it finished.');
}
