export type TrackerCategory =
  | 'Advertising'
  | 'Analytics'
  | 'Session Replay'
  | 'Social'
  | 'Fingerprinting'
  | 'Tag Manager'
  | 'Marketing'
  | 'Bot Protection'
  | 'Consent';

export type TrackerRisk = 'high' | 'medium' | 'low' | 'none';

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export type Phase = 'pre' | 'reject' | 'accept';

export type VerdictId = 'red-handed' | 'broken-reject' | 'low-risk' | 'clean';

export interface TrackerRule {
  id: string;
  company: string;
  category: TrackerCategory;
  risk: TrackerRisk;
  domains: string[];
  /** Pathname must equal or sit under one of these. Omit to match the whole host. */
  paths?: string[];
}

export interface TrackerRef {
  id: string;
  company: string;
  category: TrackerCategory;
  risk: TrackerRisk;
}

export interface CookieRecord {
  name: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
  party: 'first' | 'third';
  tracking: boolean;
  phase: Phase;
}

export interface StorageRecord {
  area: 'local' | 'session';
  key: string;
  valuePreview: string;
  length: number;
  phase: Phase;
}

export interface RequestRecord {
  url: string;
  host: string;
  method: string;
  resourceType: string;
  party: 'first' | 'third';
  phase: Phase;
  /** Milliseconds after the phase started. */
  offsetMs: number;
  afterConsentClick: boolean;
  tracker: TrackerRef | null;
}

export interface FingerprintSignal {
  api: string;
  detail: string;
  phase: Phase;
  strong: boolean;
  afterConsentClick: boolean;
}

export interface TrackerHit {
  id: string;
  company: string;
  category: TrackerCategory;
  risk: TrackerRisk;
  phases: Phase[];
  hosts: string[];
  sampleUrls: string[];
  count: number;
  afterReject: boolean;
}

export interface TimelineEvent {
  phase: Phase;
  kind: 'tracker' | 'cookie' | 'storage' | 'fingerprint' | 'consent';
  label: string;
  meta: string;
  category?: TrackerCategory | 'Cookie' | 'Storage' | 'Fingerprint';
}

export interface ConsentResult {
  detected: boolean;
  cmp: string | null;
  hasAccept: boolean;
  hasReject: boolean;
  acceptClicked: boolean;
  rejectClicked: boolean;
  acceptLabel: string | null;
  rejectLabel: string | null;
  notes: string[];
}

export interface SignalHit {
  found: boolean;
  evidence?: string;
}

export interface DpdpResult {
  policyUrl: string | null;
  fetched: boolean;
  fetchError: string | null;
  signals: {
    grievanceOfficer: SignalHit;
    contactEmail: SignalHit;
    purposes: SignalHit;
    thirdPartySharing: SignalHit;
    retention: SignalHit;
    withdrawal: SignalHit;
  };
  disclaimer: string;
}

export interface Deduction {
  id: string;
  label: string;
  points: number;
  detail: string;
}

export interface FixItem {
  priority: 'P0' | 'P1' | 'P2';
  title: string;
  why: string;
  action: string;
}

export interface Verdict {
  id: VerdictId;
  title: string;
  detail: string;
}

export interface PhaseSummary {
  trackerCount: number;
  cookieCount: number;
  fingerprintCount: number;
  events: TimelineEvent[];
}

export interface ScanResult {
  id: string;
  inputUrl: string;
  finalUrl: string;
  domain: string;
  scannedAt: string;
  durationMs: number;
  locale: string;
  score: number;
  grade: Grade;
  verdicts: Verdict[];
  primaryVerdict: Verdict;
  counts: {
    preConsentTrackers: number;
    preConsentCookies: number;
    preConsentTrackingCookies: number;
    fingerprintSignals: number;
    rejectTrackers: number;
    acceptTrackers: number;
  };
  headline: string;
  phases: {
    pre: PhaseSummary;
    reject: PhaseSummary | null;
    accept: PhaseSummary | null;
  };
  cookies: CookieRecord[];
  storage: StorageRecord[];
  requests: RequestRecord[];
  trackers: TrackerHit[];
  otherThirdParties: string[];
  fingerprint: FingerprintSignal[];
  consent: ConsentResult;
  dpdp: DpdpResult;
  deductions: Deduction[];
  fixes: FixItem[];
}

export interface ScanJobView {
  id: string;
  status: 'running' | 'done' | 'error';
  url: string;
  error?: string;
  result?: ScanResult;
}

export const DPDP_DISCLAIMER =
  'This checklist is practical technical guidance for spotting common DPDP Act 2023 notice signals. It is not legal advice and does not determine whether a site is compliant.';
