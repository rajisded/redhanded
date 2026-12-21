import type { TrackerRef, TrackerRule } from '../../shared/types.js';
import { TRACKER_RULES } from './rules.js';

export interface TrackerMatch extends TrackerRef {
  host: string;
}

export function matchTracker(rawUrl: string, rules: TrackerRule[] = TRACKER_RULES): TrackerMatch | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const path = url.pathname || '/';

  let best: { rule: TrackerRule; domain: string } | null = null;
  for (const rule of rules) {
    for (const domain of rule.domains) {
      const needle = domain.toLowerCase();
      if (!(host === needle || host.endsWith(`.${needle}`))) continue;
      if (rule.paths && !rule.paths.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) continue;
      if (!best || needle.length > best.domain.length) {
        best = { rule, domain: needle };
      }
    }
  }
  if (!best) return null;
  return {
    id: best.rule.id,
    company: best.rule.company,
    category: best.rule.category,
    risk: best.rule.risk,
    host,
  };
}
