import type { SignalHit } from '../../shared/types.js';
import { DPDP_DISCLAIMER } from '../../shared/types.js';

export interface PolicyLink {
  href: string;
  text: string;
}

export interface PolicySignals {
  grievanceOfficer: SignalHit;
  contactEmail: SignalHit;
  purposes: SignalHit;
  thirdPartySharing: SignalHit;
  retention: SignalHit;
  withdrawal: SignalHit;
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export function findPolicyLink(links: PolicyLink[], pageUrl: string): string | null {
  let best: { href: string; score: number } | null = null;
  for (const link of links) {
    const text = link.text.replace(/\s+/g, ' ').trim().toLowerCase();
    const href = link.href.trim();
    if (!href || href.startsWith('javascript:') || href.startsWith('mailto:')) continue;
    let absolute: string;
    try {
      absolute = new URL(href, pageUrl).toString();
    } catch {
      continue;
    }
    const score = scorePolicyCandidate(text, absolute);
    if (score <= 0) continue;
    if (!best || score > best.score) best = { href: absolute, score };
  }
  return best?.href ?? null;
}

export function scorePolicyCandidate(text: string, href: string): number {
  const path = safePath(href);
  let score = 0;
  if (/privacy policy/.test(text)) score = Math.max(score, 100);
  if (/privacy notice/.test(text)) score = Math.max(score, 95);
  if (/data protection policy/.test(text)) score = Math.max(score, 90);
  if (text === 'privacy' || text === 'privacy policy.') score = Math.max(score, 80);
  if (/\/privacy-policy(?:\/|$)/.test(path) || /\/privacypolicy(?:\/|$)/.test(path)) score = Math.max(score, 92);
  if (/\/privacy-notice(?:\/|$)/.test(path)) score = Math.max(score, 90);
  if (/\/privacy(?:\/|$)/.test(path)) score = Math.max(score, 78);
  if (/\/legal\/privacy/.test(path) || /\/policies\/privacy/.test(path)) score = Math.max(score, 88);
  if (/cookie settings|cookie preferences|do not sell|opt-?out of sale/.test(text)) score = 0;
  return score;
}

export function analyzePolicyText(raw: string): PolicySignals {
  const text = htmlToText(raw);
  return {
    grievanceOfficer: findEvidence(text, [
      /grievance officer/i,
      /nodal officer/i,
      /data protection officer/i,
      /grievance redressal/i,
    ]),
    contactEmail: findEvidence(text, [EMAIL]),
    purposes: findEvidence(text, [
      /purpose of (collection|processing)/i,
      /we (collect|use|process) (your )?(personal )?(data|information)/i,
      /for the following purposes/i,
      /personal data (is|we) (collect|use|process)/i,
      /why we (collect|use|process)/i,
    ]),
    thirdPartySharing: findEvidence(text, [
      /third[- ]part(y|ies)/i,
      /share (your )?(personal )?(data|information) with/i,
      /service providers/i,
      /disclose your/i,
    ]),
    retention: findEvidence(text, [
      /retention/i,
      /retain(?:ed|s)? (your )?(personal )?(data|information)/i,
      /stored for/i,
      /kept for \d+/i,
      /keep your (data|information) for/i,
      /for a period of/i,
    ]),
    withdrawal: findEvidence(text, [
      /withdraw(?:al)? (of )?(your )?consent/i,
      /right to (erasure|deletion)/i,
      /request deletion/i,
      /delete your (personal )?(data|information|account)/i,
      /you may (?:request|ask)[^.]{0,80}delet/i,
    ]),
  };
}

export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findEvidence(text: string, patterns: RegExp[]): SignalHit {
  for (const pattern of patterns) {
    const flags = pattern.flags.replace('g', '');
    const matcher = new RegExp(pattern.source, flags);
    const match = matcher.exec(text);
    if (!match || match.index < 0) continue;
    const start = Math.max(0, match.index - 70);
    const end = Math.min(text.length, match.index + match[0].length + 90);
    const evidence = text.slice(start, end).replace(/\s+/g, ' ').trim();
    return { found: true, evidence: evidence.slice(0, 220) };
  }
  return { found: false };
}

export { DPDP_DISCLAIMER };

function safePath(href: string): string {
  try {
    return new URL(href).pathname.toLowerCase();
  } catch {
    return href.toLowerCase();
  }
}
