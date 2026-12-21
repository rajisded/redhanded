import type { Frame, Page } from 'playwright';
import type { PolicyLink } from '../dpdp/check.js';
import { inPage } from './inPage.js';

export interface ConsentInspection {
  detected: boolean;
  cmp: string | null;
  hasAccept: boolean;
  hasReject: boolean;
  acceptLabel: string | null;
  rejectLabel: string | null;
  marked: boolean;
}

const EMPTY: ConsentInspection = {
  detected: false,
  cmp: null,
  hasAccept: false,
  hasReject: false,
  acceptLabel: null,
  rejectLabel: null,
  marked: false,
};

export async function inspectConsent(page: Page, action: 'detect' | 'accept' | 'reject'): Promise<ConsentInspection> {
  let merged = { ...EMPTY };
  for (const frame of page.frames()) {
    let found: ConsentInspection | null = null;
    try {
      found = await frame.evaluate(evaluateConsent, action);
    } catch {
      continue;
    }
    if (!found) continue;
    merged = mergeConsent(merged, found);
    if (found.marked) merged.marked = true;
  }
  return merged;
}

export async function clickMarked(page: Page): Promise<boolean> {
  for (const frame of page.frames()) {
    const clicked = await clickInFrame(frame);
    if (clicked) return true;
  }
  return false;
}

async function clickInFrame(frame: Frame): Promise<boolean> {
  try {
    const locator = frame.locator('[data-rh-target="go"]');
    if ((await locator.count()) === 0) return false;
    await locator.first().click({ timeout: 4000 });
    return true;
  } catch {
    return false;
  }
}

export async function collectLinks(page: Page): Promise<PolicyLink[]> {
  const all: PolicyLink[] = [];
  for (const frame of page.frames()) {
    try {
      const links = await frame.evaluate(collectLinkFn);
      all.push(...links);
    } catch {
      continue;
    }
  }
  return all;
}

function mergeConsent(left: ConsentInspection, right: ConsentInspection): ConsentInspection {
  return {
    detected: left.detected || right.detected,
    cmp: left.cmp || right.cmp,
    hasAccept: left.hasAccept || right.hasAccept,
    hasReject: left.hasReject || right.hasReject,
    acceptLabel: left.acceptLabel || right.acceptLabel,
    rejectLabel: left.rejectLabel || right.rejectLabel,
    marked: left.marked || right.marked,
  };
}

const collectLinkFn = inPage<() => PolicyLink[]>(
  [],
  `const out = [];
  const visit = (root) => {
    root.querySelectorAll('a[href]').forEach((node) => {
      out.push({
        href: node.href,
        text: (node.innerText || node.getAttribute('aria-label') || '').slice(0, 180),
      });
    });
    root.querySelectorAll('*').forEach((element) => {
      if (element.shadowRoot) visit(element.shadowRoot);
    });
  };
  visit(document);
  return out;`,
);

const evaluateConsent = inPage<(action: 'detect' | 'accept' | 'reject') => ConsentInspection>(
  ['action'],
  `const REJECT = [
    [/reject all/i, 100],
    [/decline all/i, 100],
    [/deny all/i, 96],
    [/reject non-essential/i, 94],
    [/only necessary/i, 90],
    [/necessary only/i, 90],
    [/essential only/i, 90],
    [/only essential/i, 90],
    [/use necessary/i, 84],
    [/reject/i, 72],
    [/decline/i, 72],
    [/deny/i, 64],
    [/opt out/i, 64],
    [/refuse/i, 64],
    [/disagree/i, 58],
  ];
  const ACCEPT = [
    [/accept all/i, 100],
    [/allow all/i, 100],
    [/agree to all/i, 96],
    [/accept and close/i, 90],
    [/accept & close/i, 90],
    [/enable all/i, 88],
    [/i agree/i, 80],
    [/accept/i, 72],
    [/allow/i, 64],
    [/agree/i, 60],
    [/got it/i, 48],
  ];
  const CMP = [
    { id: 'OneTrust', banner: '#onetrust-banner-sdk, #onetrust-consent-sdk', accept: '#onetrust-accept-btn-handler', reject: '#onetrust-reject-all-handler' },
    { id: 'Cookiebot', banner: '#CybotCookiebotDialog', accept: '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll, #CybotCookiebotDialogBodyButtonAccept', reject: '#CybotCookiebotDialogBodyButtonDecline' },
    { id: 'CookieYes', banner: '.cky-consent-container, #cky-consent', accept: '.cky-btn-accept', reject: '.cky-btn-reject' },
    { id: 'Didomi', banner: '#didomi-host, .didomi-notice, .didomi-popup-container', accept: '#didomi-notice-agree-button', reject: '#didomi-notice-disagree-button' },
    { id: 'Quantcast', banner: '#qc-cmp2-container, .qc-cmp2-container', accept: '', reject: '' },
    { id: 'Usercentrics', banner: '#usercentrics-root', accept: '', reject: '' },
  ];
  function visible(el) {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width >= 8 && rect.height >= 8;
  }
  function labelOf(el) {
    const aria = el.getAttribute('aria-label') || '';
    const text = el.innerText || el.value || '';
    return (aria || text).replace(/\\s+/g, ' ').trim();
  }
  function walk(root, out) {
    root.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"], a').forEach((node) => out.push(node));
    root.querySelectorAll('*').forEach((element) => {
      if (element.shadowRoot) walk(element.shadowRoot, out);
    });
  }
  const controls = [];
  walk(document, controls);
  function best(patterns, selector) {
    let winner = null;
    if (selector) {
      document.querySelectorAll(selector).forEach((el) => {
        if (!visible(el)) return;
        const label = labelOf(el).slice(0, 80);
        if (!label) return;
        if (!winner || 180 > winner.score) winner = { el, label, score: 180 };
      });
    }
    for (const el of controls) {
      if (!visible(el)) continue;
      const label = labelOf(el);
      if (!label || label.length > 70) continue;
      let score = 0;
      for (const pair of patterns) {
        if (pair[0].test(label)) score = Math.max(score, pair[1]);
      }
      if (score >= 48 && (!winner || score > winner.score)) winner = { el, label, score };
    }
    return winner;
  }
  let cmp = null;
  let acceptSelector = '';
  let rejectSelector = '';
  for (const item of CMP) {
    const banner = document.querySelector(item.banner);
    if (banner) {
      cmp = item.id;
      acceptSelector = item.accept;
      rejectSelector = item.reject;
      break;
    }
  }
  const accept = best(ACCEPT, acceptSelector);
  const reject = best(REJECT, rejectSelector);
  const bodyText = (document.body && document.body.innerText || '').slice(0, 8000).toLowerCase();
  const mentionsConsent = /cookie|consent|privacy preference|we use|gdpr|dpdp/.test(bodyText);
  const detected = Boolean(cmp || (accept && reject) || (mentionsConsent && (accept || reject)));
  document.querySelectorAll('[data-rh-target]').forEach((el) => el.removeAttribute('data-rh-target'));
  let marked = false;
  if (action === 'accept' && accept) {
    accept.el.setAttribute('data-rh-target', 'go');
    marked = true;
  }
  if (action === 'reject' && reject) {
    reject.el.setAttribute('data-rh-target', 'go');
    marked = true;
  }
  return {
    detected,
    cmp,
    hasAccept: Boolean(accept),
    hasReject: Boolean(reject),
    acceptLabel: accept ? accept.label : null,
    rejectLabel: reject ? reject.label : null,
    marked,
  };`,
);
