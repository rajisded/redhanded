import type { FixItem } from '../../shared/types.js';
import type { FindingsInput } from './findings.js';

export function buildFixes(findings: FindingsInput): FixItem[] {
  const fixes: FixItem[] = [];
  const serious = findings.preTrackers.filter((tracker) => tracker.risk === 'high' || tracker.risk === 'medium');
  const names = [...new Set(serious.map((tracker) => tracker.company))];

  if (names.length || findings.strongFingerprint || findings.trackingCookies > 0) {
    fixes.push({
      priority: 'P0',
      title: 'Block tags until the visitor makes a choice',
      why: names.length
        ? `${names.join(', ')} ran on the first load, before Accept or Reject.`
        : 'Tracking cookies or fingerprinting ran before a choice.',
      action: names.length
        ? `Remove ${names.join(', ')} from the initial HTML. Load them only from the consent callback after an explicit Accept. If you use Google tags, set Consent Mode defaults to denied and update them only after the choice.`
        : 'Stop setting tracker cookies and stop calling canvas, WebGL, or audio fingerprinting APIs until Accept.',
    });
  }

  if (findings.strongFingerprint) {
    fixes.push({
      priority: 'P0',
      title: 'Remove fingerprinting from the first page view',
      why: `These APIs ran before consent: ${findings.fingerprintApis.filter((api) => /^(canvas\.|webgl|audio\.|fonts\.)/.test(api)).join(', ') || 'canvas, WebGL, or audio'}.`,
      action: 'Delete fingerprint scripts from the initial page. If a fraud vendor is required, load it only after consent, or after a logged-in security event, and say so in the notice.',
    });
  }

  if (findings.brokenReject) {
    const rejected = [...new Set(findings.rejectTrackers.map((tracker) => tracker.company))];
    fixes.push({
      priority: 'P0',
      title: 'Make Reject actually stop tags',
      why: rejected.length
        ? `After Reject, these still fired: ${rejected.join(', ')}.`
        : 'Tracking continued after Reject was clicked.',
      action: 'Wire the Reject button to the CMP deny path. Fire the vendor opt-out, set Consent Mode to denied, and do not execute the tag payload. Re-test in a fresh private window: the network panel should stay quiet after Reject.',
    });
  }

  if (!findings.bannerDetected && (names.length || findings.trackingCookies > 0 || findings.strongFingerprint)) {
    fixes.push({
      priority: 'P0',
      title: 'Show a notice before any non-essential tag',
      why: 'An India-locale first visit (en-IN, Asia/Kolkata) saw tracking and no consent banner.',
      action: 'Show a clear notice to visitors in India, not only in the EU. Name the purposes, link the privacy notice, and give Accept and Reject the same visual weight.',
    });
  } else if (findings.bannerDetected && !findings.hasReject) {
    fixes.push({
      priority: 'P0',
      title: 'Add a Reject control with equal weight',
      why: 'The banner can be accepted, and it offers no Reject, Decline, or necessary-only action.',
      action: 'Add a Reject all or Necessary only button on the first layer of the banner. Do not hide refusal inside a second screen.',
    });
  }

  if (findings.trackingCookies > 0) {
    fixes.push({
      priority: 'P1',
      title: 'Stop dropping tracker cookies early',
      why: `${findings.trackingCookies} known tracking cookie${findings.trackingCookies === 1 ? '' : 's'} were present before a choice.`,
      action: 'Audit Set-Cookie headers and document.cookie writes. Delete _ga, _gid, _fbp, and similar cookies when the visitor rejects, and do not set them on the first response.',
    });
  }

  if (findings.thirdPartyCookies > 0) {
    fixes.push({
      priority: 'P1',
      title: 'Review third-party cookies',
      why: `${findings.thirdPartyCookies} third-party cookie${findings.thirdPartyCookies === 1 ? '' : 's'} landed before a choice.`,
      action: 'Drop embeds and pixels that set cross-site cookies, or swap them for a click-to-load facade. Keep SameSite=Lax or Strict on cookies you do control.',
    });
  }

  if (!findings.policyFound) {
    fixes.push({
      priority: 'P1',
      title: 'Publish a privacy notice and link it in the footer',
      why: 'The page had no discoverable privacy policy or privacy notice link.',
      action: 'Add a footer link labelled Privacy Policy. State purposes, third-party sharing, retention, a Grievance Officer with email, and how to withdraw consent or request deletion.',
    });
  } else if (!findings.policyFetched) {
    fixes.push({
      priority: 'P1',
      title: 'Make the privacy policy URL publicly readable',
      why: findings.policyError || 'The policy link was found but could not be fetched.',
      action: 'Serve the policy over HTTPS without a login wall, and keep the link on every page.',
    });
  } else {
    const missing: string[] = [];
    if (!findings.dpdp.grievanceOfficer && !findings.dpdp.contactEmail) missing.push('a Grievance Officer and contact email');
    if (!findings.dpdp.purposes) missing.push('the purposes of collection');
    if (!findings.dpdp.thirdPartySharing) missing.push('third-party or service-provider sharing');
    if (!findings.dpdp.retention) missing.push('how long data is retained');
    if (!findings.dpdp.withdrawal) missing.push('how to withdraw consent or request deletion');
    if (missing.length) {
      fixes.push({
        priority: 'P1',
        title: 'Fill the gaps in the privacy notice',
        why: `The policy is missing: ${missing.join('; ')}.`,
        action: `Add a short section for each gap: ${missing.join('; ')}. Keep the wording specific to this site. This is a drafting checklist, not a legal opinion.`,
      });
    }
  }

  const low = findings.preTrackers.filter((tracker) => tracker.risk === 'low' && tracker.category !== 'Bot Protection');
  if (low.length) {
    fixes.push({
      priority: 'P2',
      title: 'Decide whether privacy analytics wait for consent',
      why: `${[...new Set(low.map((tracker) => tracker.company))].join(', ')} loaded before a choice.`,
      action: 'If the notice promises consent before analytics, gate these scripts too. If you rely on a strictly necessary claim, say that in the notice and keep the vendor list short.',
    });
  }

  if (!fixes.length) {
    fixes.push({
      priority: 'P2',
      title: 'Re-run this audit after the next tag change',
      why: 'This visit did not show pre-consent tracking.',
      action: 'Put the audit in the release checklist. Tag managers tend to grow new vendors without a code review.',
    });
  }

  const rank = { P0: 0, P1: 1, P2: 2 };
  return fixes.sort((a, b) => rank[a.priority] - rank[b.priority]);
}
