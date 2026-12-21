import type { Deduction, Grade, TrackerRef, Verdict, VerdictId } from '../../shared/types.js';

export type { Deduction, Grade, TrackerRef, Verdict, VerdictId };

export interface FindingsInput {
  preTrackers: TrackerRef[];
  rejectTrackers: TrackerRef[];
  strongFingerprint: boolean;
  weakFingerprint: boolean;
  fingerprintApis: string[];
  trackingCookies: number;
  thirdPartyCookies: number;
  bannerDetected: boolean;
  hasAccept: boolean;
  hasReject: boolean;
  rejectClicked: boolean;
  brokenReject: boolean;
  policyFound: boolean;
  policyFetched: boolean;
  policyError?: string | null;
  dpdp: {
    grievanceOfficer: boolean;
    contactEmail: boolean;
    purposes: boolean;
    thirdPartySharing: boolean;
    retention: boolean;
    withdrawal: boolean;
  };
}
