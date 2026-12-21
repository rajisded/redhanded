import type { Deduction, FindingsInput, Grade, TrackerRef, Verdict } from './findings.js';

export interface ScoreOutput {
  score: number;
  grade: Grade;
  deductions: Deduction[];
  verdicts: Verdict[];
  primaryVerdict: Verdict;
}

const CATEGORY_WEIGHT: Record<string, { each: number; cap: number; id: string; label: string }> = {
  Advertising: { each: 8, cap: 24, id: 'pre-ads', label: 'Advertising tags before consent' },
  Analytics: { each: 6, cap: 18, id: 'pre-analytics', label: 'Analytics tags before consent' },
  'Session Replay': { each: 12, cap: 24, id: 'pre-replay', label: 'Session replay before consent' },
  Social: { each: 6, cap: 12, id: 'pre-social', label: 'Social pixels before consent' },
  'Tag Manager': { each: 8, cap: 8, id: 'pre-tag-manager', label: 'Tag manager before consent' },
  Fingerprinting: { each: 10, cap: 10, id: 'pre-fp-lib', label: 'Fingerprinting service before consent' },
  Marketing: { each: 6, cap: 12, id: 'pre-marketing', label: 'Marketing tags before consent' },
};

export function gradeFor(score: number): Grade {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

export function scoreFindings(findings: FindingsInput): ScoreOutput {
  const deductions: Deduction[] = [];
  const deduct = (id: string, label: string, points: number, detail: string) => {
    if (points <= 0) return;
    deductions.push({ id, label, points, detail });
  };

  const counted = findings.preTrackers.filter((tracker) => tracker.risk === 'high' || tracker.risk === 'medium');
  const low = findings.preTrackers.filter((tracker) => tracker.risk === 'low');
  const tracked = counted.length > 0 || findings.strongFingerprint || findings.trackingCookies > 0;

  if (tracked) {
    const names = uniqueCompanies(counted);
    deduct(
      'pre-consent',
      'Tracked before consent',
      22,
      names.length
        ? `Loaded before a choice: ${names.join(', ')}.`
        : findings.strongFingerprint
          ? 'Browser fingerprinting APIs ran before a choice.'
          : 'Known tracking cookies were set before a choice.',
    );
  }

  for (const [category, weight] of Object.entries(CATEGORY_WEIGHT)) {
    const group = counted.filter((tracker) => tracker.category === category);
    if (!group.length) continue;
    const points = Math.min(weight.cap, group.length * weight.each);
    deduct(weight.id, weight.label, points, uniqueCompanies(group).join(', '));
  }

  if (findings.strongFingerprint) {
    deduct(
      'fingerprint-api',
      'Fingerprinting APIs before consent',
      12,
      findings.fingerprintApis.filter(isStrongApi).join(', ') || 'Canvas, WebGL, audio, or font probes.',
    );
  } else if (findings.weakFingerprint) {
    deduct(
      'fingerprint-weak',
      'Device probes before consent',
      3,
      findings.fingerprintApis.join(', ') || 'Hardware or plugin properties were read.',
    );
  }

  if (findings.trackingCookies > 0) {
    deduct(
      'tracking-cookies',
      'Tracking cookies before consent',
      Math.min(12, findings.trackingCookies * 4),
      `${findings.trackingCookies} known tracking cookie${findings.trackingCookies === 1 ? '' : 's'} set before a choice.`,
    );
  }

  if (findings.thirdPartyCookies > 0) {
    deduct(
      'third-party-cookies',
      'Other third-party cookies',
      Math.min(9, findings.thirdPartyCookies * 3),
      `${findings.thirdPartyCookies} third-party cookie${findings.thirdPartyCookies === 1 ? '' : 's'} that are not on the known-tracker list.`,
    );
  }

  if (!tracked && low.length) {
    deduct(
      'low-risk',
      'Low-risk analytics before consent',
      Math.min(8, low.length * 4),
      uniqueCompanies(low).join(', '),
    );
  } else if (tracked && low.length) {
    deduct(
      'low-risk',
      'Low-risk analytics before consent',
      Math.min(6, low.length * 3),
      uniqueCompanies(low).join(', '),
    );
  }

  if (findings.brokenReject) {
    deduct(
      'broken-reject',
      'Reject did not stop trackers',
      30,
      findings.rejectTrackers.length
        ? `Still fired after Reject: ${uniqueCompanies(findings.rejectTrackers).join(', ')}.`
        : 'Tracking cookies or fingerprinting continued after Reject.',
    );
  }

  if (!findings.bannerDetected && tracked) {
    deduct(
      'no-banner',
      'No consent notice on an India-locale visit',
      8,
      'The first-time visit used en-IN and Asia/Kolkata and never saw a banner, while tracking still ran.',
    );
  } else if (findings.bannerDetected && findings.hasAccept && !findings.hasReject) {
    deduct(
      'no-reject',
      'No Reject control',
      10,
      'The banner offers Accept and no equivalent Reject, Decline, or necessary-only choice.',
    );
  } else if (findings.bannerDetected && findings.hasReject && !findings.rejectClicked) {
    deduct(
      'reject-failed',
      'Reject control could not be used',
      8,
      'A Reject control was visible but the audit could not activate it.',
    );
  }

  if (!findings.policyFound) {
    deduct('no-policy', 'No privacy policy link', 12, 'No privacy policy or privacy notice link was found on the page.');
  } else if (!findings.policyFetched) {
    deduct(
      'policy-unreadable',
      'Privacy policy could not be read',
      6,
      findings.policyError || 'The policy URL was found but the fetch failed.',
    );
  } else {
    if (!findings.dpdp.grievanceOfficer && !findings.dpdp.contactEmail) {
      deduct('dpdp-grievance', 'No grievance contact in the policy', 5, 'No Grievance Officer, DPO, or contact email was found.');
    }
    if (!findings.dpdp.purposes) {
      deduct('dpdp-purpose', 'No collection purpose in the policy', 4, 'The policy text did not state why personal data is collected.');
    }
    if (!findings.dpdp.thirdPartySharing) {
      deduct('dpdp-sharing', 'No third-party sharing disclosure', 4, 'The policy text did not mention sharing with third parties or service providers.');
    }
    if (!findings.dpdp.retention) {
      deduct('dpdp-retention', 'No retention period in the policy', 3, 'The policy text did not say how long personal data is kept.');
    }
    if (!findings.dpdp.withdrawal) {
      deduct('dpdp-withdrawal', 'No withdrawal or deletion right', 4, 'The policy text did not mention withdrawing consent or deleting data.');
    }
  }

  const spent = deductions.reduce((sum, item) => sum + item.points, 0);
  const score = Math.max(0, 100 - spent);
  const verdicts = buildVerdicts(findings, tracked);
  return {
    score,
    grade: gradeFor(score),
    deductions,
    verdicts,
    primaryVerdict: verdicts[0]!,
  };
}

function buildVerdicts(findings: FindingsInput, tracked: boolean): Verdict[] {
  const list: Verdict[] = [];
  if (tracked) {
    const names = uniqueCompanies(findings.preTrackers.filter((tracker) => tracker.risk === 'high' || tracker.risk === 'medium'));
    list.push({
      id: 'red-handed',
      title: 'Caught Red-Handed: tracked before consent',
      detail: names.length
        ? `${names.join(', ')} fired before the visitor made a choice.`
        : findings.trackingCookies
          ? 'Known tracking cookies were set before the visitor made a choice.'
          : 'Fingerprinting APIs ran before the visitor made a choice.',
    });
  }
  if (findings.brokenReject) {
    const names = uniqueCompanies(findings.rejectTrackers);
    list.push({
      id: 'broken-reject',
      title: 'Broken Reject: trackers still fired after clicking Reject',
      detail: names.length
        ? `${names.join(', ')} still fired after Reject.`
        : 'Tracking continued after Reject was clicked.',
    });
  }
  if (!tracked && findings.preTrackers.some((tracker) => tracker.risk === 'low')) {
    list.push({
      id: 'low-risk',
      title: 'Low-risk tags before consent',
      detail: `${uniqueCompanies(findings.preTrackers.filter((tracker) => tracker.risk === 'low')).join(', ')} loaded before a choice. This is narrower than adtech, and it is still early.`,
    });
  }
  if (!list.length) {
    list.push({
      id: 'clean',
      title: 'No pre-consent tracking detected',
      detail: 'This first-time visit did not match advertising, analytics, replay, social pixels, or fingerprinting before a choice.',
    });
  }
  return list;
}

function uniqueCompanies(trackers: TrackerRef[]): string[] {
  return [...new Set(trackers.map((tracker) => tracker.company))];
}

export function isStrongApi(api: string): boolean {
  return /^(canvas\.|webgl|audio\.|fonts\.)/.test(api);
}
