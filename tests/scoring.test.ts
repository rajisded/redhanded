import { describe, expect, it } from 'vitest';
import type { FindingsInput } from '../src/server/scoring/findings';
import { gradeFor, scoreFindings } from '../src/server/scoring/score';
import type { TrackerRef } from '../src/shared/types';

function findings(patch: Partial<FindingsInput> = {}): FindingsInput {
  return {
    preTrackers: [],
    rejectTrackers: [],
    strongFingerprint: false,
    weakFingerprint: false,
    fingerprintApis: [],
    trackingCookies: 0,
    thirdPartyCookies: 0,
    bannerDetected: true,
    hasAccept: true,
    hasReject: true,
    rejectClicked: true,
    brokenReject: false,
    policyFound: true,
    policyFetched: true,
    dpdp: {
      grievanceOfficer: true,
      contactEmail: true,
      purposes: true,
      thirdPartySharing: true,
      retention: true,
      withdrawal: true,
    },
    ...patch,
  };
}

function tracker(partial: Partial<TrackerRef> & Pick<TrackerRef, 'id' | 'company' | 'category'>): TrackerRef {
  return { risk: 'high', ...partial };
}

describe('scoring engine', () => {
  it('gives a clean visit a perfect score', () => {
    const scored = scoreFindings(findings());
    expect(scored.score).toBe(100);
    expect(scored.grade).toBe('A');
    expect(scored.deductions).toEqual([]);
    expect(scored.primaryVerdict.id).toBe('clean');
  });

  it('marks analytics and a tracking cookie before consent as red-handed', () => {
    const scored = scoreFindings(
      findings({
        preTrackers: [tracker({ id: 'google-analytics', company: 'Google Analytics', category: 'Analytics' })],
        trackingCookies: 1,
      }),
    );
    expect(scored.score).toBe(68);
    expect(scored.grade).toBe('D');
    expect(scored.primaryVerdict.id).toBe('red-handed');
    expect(scored.primaryVerdict.title).toBe('Caught Red-Handed: tracked before consent');
    expect(scored.deductions.map((item) => item.points)).toEqual([22, 6, 4]);
  });

  it('caps a pile of ad tags and floors the score at zero', () => {
    const preTrackers = Array.from({ length: 12 }, (_, index) =>
      tracker({ id: `ad-${index}`, company: `Network ${index}`, category: 'Advertising' }),
    );
    const scored = scoreFindings(findings({ preTrackers, policyFound: false }));
    expect(scored.deductions.find((item) => item.id === 'pre-ads')?.points).toBe(24);
    expect(scored.score).toBeGreaterThanOrEqual(0);
    expect(scored.score).toBe(100 - scored.deductions.reduce((sum, item) => sum + item.points, 0));
  });

  it('flags a broken reject even when the first load was quiet', () => {
    const scored = scoreFindings(
      findings({
        brokenReject: true,
        rejectTrackers: [tracker({ id: 'meta-pixel', company: 'Meta Pixel', category: 'Social' })],
      }),
    );
    expect(scored.primaryVerdict.id).toBe('broken-reject');
    expect(scored.primaryVerdict.title).toBe('Broken Reject: trackers still fired after clicking Reject');
    expect(scored.score).toBe(70);
    expect(scored.grade).toBe('C');
  });

  it('keeps low-risk analytics off the red-handed verdict', () => {
    const scored = scoreFindings(
      findings({
        preTrackers: [tracker({ id: 'plausible', company: 'Plausible', category: 'Analytics', risk: 'low' })],
      }),
    );
    expect(scored.score).toBe(96);
    expect(scored.grade).toBe('A');
    expect(scored.primaryVerdict.id).toBe('low-risk');
  });

  it('deducts missing notice signals only when a policy was actually read', () => {
    const missing = scoreFindings(
      findings({
        dpdp: {
          grievanceOfficer: false,
          contactEmail: false,
          purposes: false,
          thirdPartySharing: false,
          retention: false,
          withdrawal: false,
        },
      }),
    );
    expect(missing.score).toBe(80);
    expect(missing.deductions.map((item) => item.id)).toEqual([
      'dpdp-grievance',
      'dpdp-purpose',
      'dpdp-sharing',
      'dpdp-retention',
      'dpdp-withdrawal',
    ]);

    const unread = scoreFindings(findings({ policyFetched: false, policyError: 'down' }));
    expect(unread.deductions.map((item) => item.id)).toEqual(['policy-unreadable']);
    expect(unread.score).toBe(94);
  });

  it('grades the boundaries', () => {
    expect(gradeFor(100)).toBe('A');
    expect(gradeFor(90)).toBe('A');
    expect(gradeFor(89)).toBe('B');
    expect(gradeFor(80)).toBe('B');
    expect(gradeFor(79)).toBe('C');
    expect(gradeFor(70)).toBe('C');
    expect(gradeFor(69)).toBe('D');
    expect(gradeFor(60)).toBe('D');
    expect(gradeFor(59)).toBe('F');
  });
});
