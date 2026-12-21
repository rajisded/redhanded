import { useMemo, useState } from 'react';
import type { ScanResult, TrackerCategory, TrackerHit } from '../../shared/types';

const FILTERS: Array<TrackerCategory | 'All'> = [
  'All',
  'Advertising',
  'Analytics',
  'Session Replay',
  'Social',
  'Fingerprinting',
  'Tag Manager',
  'Marketing',
];

export function AuditResult({ result, scanId }: { result: ScanResult; scanId: string }) {
  const tone = toneFor(result.primaryVerdict.id);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [query, setQuery] = useState('');
  const [phase, setPhase] = useState<'all' | 'pre' | 'reject' | 'accept'>('all');

  const trackers = useMemo(() => {
    return result.trackers.filter((tracker) => {
      if (filter !== 'All' && tracker.category !== filter) return false;
      if (phase !== 'all' && !tracker.phases.includes(phase)) return false;
      const haystack = `${tracker.company} ${tracker.hosts.join(' ')}`.toLowerCase();
      return haystack.includes(query.trim().toLowerCase());
    });
  }, [result.trackers, filter, query, phase]);

  return (
    <div className="space-y-6">
      <section className={`rounded-3xl border bg-panel/90 p-5 shadow-card sm:p-8 ${tone.border}`}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="font-mono text-sm text-mute">{result.domain}</p>
            <h2 className={`mt-2 font-serif text-4xl leading-[0.95] sm:text-6xl ${tone.text}`}>
              {result.primaryVerdict.title}
            </h2>
            <p className="mt-4 max-w-2xl text-mute">{result.primaryVerdict.detail}</p>
            <p className="mt-4 text-lg text-bone">{result.headline}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {result.verdicts.map((verdict) => (
                <span key={verdict.id} className="rounded-full border border-white/15 px-3 py-1 text-xs text-mute">
                  {verdict.title}
                </span>
              ))}
            </div>
          </div>
          <div className={`stamp ${tone.text}`} aria-label={`Grade ${result.grade}`}>
            {result.grade}
          </div>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <Stat label="Score" value={`${result.score}`} hint="out of 100" />
          <Stat label="Trackers" value={String(result.counts.preConsentTrackers)} hint="before consent" />
          <Stat label="Cookies" value={String(result.counts.preConsentCookies)} hint={`${result.counts.preConsentTrackingCookies} tracking`} />
          <Stat label="Fingerprint" value={String(result.counts.fingerprintSignals)} hint="API calls" />
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <Download href={`/api/scans/${scanId}/report.pdf`}>PDF report</Download>
          <Download href={`/api/scans/${scanId}/report.html`}>HTML report</Download>
          <Download href={`/api/scans/${scanId}/card.png`}>X card</Download>
          <Download href={`/api/scans/${scanId}/report.json`}>JSON</Download>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <PhaseColumn title="Before consent" summary={result.phases.pre} empty="Nothing matched in the first load." />
        <PhaseColumn
          title="After Reject"
          summary={result.phases.reject}
          empty={result.consent.detected ? 'Reject was not tested.' : 'No banner, so Reject was not tested.'}
        />
        <PhaseColumn
          title="After Accept"
          summary={result.phases.accept}
          empty={result.consent.detected ? 'Accept was not tested.' : 'No banner, so Accept was not tested.'}
        />
      </section>

      <section className="rounded-3xl border border-white/10 bg-panel/80 p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="font-serif text-3xl">Trackers</h3>
            <p className="text-sm text-mute">Matched against the bundled host list. Consent tools are listed and not scored.</p>
          </div>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter company or domain"
            className="h-10 rounded-full border border-white/10 bg-black/30 px-4 font-mono text-xs outline-none"
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={`rounded-full px-3 py-1 text-xs ${filter === item ? 'bg-bone text-ink' : 'border border-white/10 text-mute'}`}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(['all', 'pre', 'reject', 'accept'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setPhase(item)}
              className={`rounded-full px-3 py-1 text-xs ${phase === item ? 'bg-white/15 text-bone' : 'text-faint'}`}
            >
              {item === 'all' ? 'Any phase' : item === 'pre' ? 'Before consent' : item === 'reject' ? 'After Reject' : 'After Accept'}
            </button>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-faint">
              <tr>
                <th className="py-2 pr-3 font-medium">Company</th>
                <th className="py-2 pr-3 font-medium">Category</th>
                <th className="py-2 pr-3 font-medium">Risk</th>
                <th className="py-2 pr-3 font-medium">Phases</th>
                <th className="py-2 font-medium">Domain</th>
              </tr>
            </thead>
            <tbody>
              {trackers.map((tracker) => (
                <tr key={tracker.id} className="border-t border-white/10">
                  <td className="py-3 pr-3">{tracker.company}</td>
                  <td className="py-3 pr-3"><Pill category={tracker.category} /></td>
                  <td className="py-3 pr-3 capitalize text-mute">{tracker.risk}</td>
                  <td className="py-3 pr-3 text-mute">{tracker.phases.join(', ')}</td>
                  <td className="py-3 font-mono text-xs text-mute">{tracker.hosts.slice(0, 2).join(', ')}</td>
                </tr>
              ))}
              {!trackers.length && (
                <tr>
                  <td colSpan={5} className="py-6 text-mute">No trackers match this filter.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-3xl border border-white/10 bg-panel/80 p-5 sm:p-6">
          <h3 className="font-serif text-3xl">Fingerprinting</h3>
          <ul className="mt-4 space-y-2 text-sm">
            {result.fingerprint.length ? (
              result.fingerprint.map((signal, index) => (
                <li key={`${signal.api}-${signal.phase}-${index}`} className="flex justify-between gap-3 border-b border-white/10 py-2">
                  <span className="font-mono text-xs">{signal.api}</span>
                  <span className="text-mute">{signal.strong ? 'strong' : 'probe'} · {signal.phase}</span>
                </li>
              ))
            ) : (
              <li className="text-mute">No fingerprinting APIs were called.</li>
            )}
          </ul>
          <h4 className="mt-6 text-xs tracking-[0.16em] text-faint">STORAGE KEYS</h4>
          <ul className="mt-2 space-y-1 text-sm text-mute">
            {result.storage.filter((item) => item.phase === 'pre').length ? (
              result.storage
                .filter((item) => item.phase === 'pre')
                .map((item) => (
                  <li key={`${item.area}-${item.key}`} className="font-mono text-xs">
                    {item.area} · {item.key}
                  </li>
                ))
            ) : (
              <li>No storage keys before consent.</li>
            )}
          </ul>
        </article>
        <article className="rounded-3xl border border-white/10 bg-panel/80 p-5 sm:p-6">
          <h3 className="font-serif text-3xl">Cookies before consent</h3>
          <ul className="mt-4 space-y-2 text-sm">
            {result.cookies.filter((cookie) => cookie.phase === 'pre').map((cookie) => (
              <li key={`${cookie.name}-${cookie.domain}`} className="border-b border-white/10 py-2">
                <div className="flex justify-between gap-3">
                  <span className="font-mono text-xs">{cookie.name}</span>
                  <span className="text-mute">{cookie.party}-party{cookie.tracking ? ' · tracking' : ''}</span>
                </div>
                <p className="mt-1 text-xs text-faint">
                  {cookie.domain} · {cookie.httpOnly ? 'httpOnly' : 'script'} · {cookie.secure ? 'secure' : 'not secure'} · {cookie.sameSite}
                </p>
              </li>
            ))}
            {!result.cookies.some((cookie) => cookie.phase === 'pre') && <li className="text-mute">No cookies before consent.</li>}
          </ul>
        </article>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-3xl border border-white/10 bg-panel/80 p-5 sm:p-6">
          <h3 className="font-serif text-3xl">DPDP notice check</h3>
          <p className="mt-2 text-sm text-mute">{result.dpdp.disclaimer}</p>
          <p className="mt-3 break-all font-mono text-xs text-faint">
            {result.dpdp.policyUrl ? result.dpdp.policyUrl : 'No privacy policy link found.'}
          </p>
          {result.dpdp.fetchError && <p className="mt-2 text-sm text-amberlit">{result.dpdp.fetchError}</p>}
          <ul className="mt-4 space-y-3 text-sm">
            <Signal label="Grievance Officer" hit={result.dpdp.signals.grievanceOfficer} />
            <Signal label="Contact email" hit={result.dpdp.signals.contactEmail} />
            <Signal label="Collection purposes" hit={result.dpdp.signals.purposes} />
            <Signal label="Third-party sharing" hit={result.dpdp.signals.thirdPartySharing} />
            <Signal label="Retention period" hit={result.dpdp.signals.retention} />
            <Signal label="Withdrawal or deletion" hit={result.dpdp.signals.withdrawal} />
          </ul>
        </article>
        <article className="rounded-3xl border border-white/10 bg-panel/80 p-5 sm:p-6">
          <h3 className="font-serif text-3xl">Fix list</h3>
          <ol className="mt-4 space-y-4">
            {result.fixes.map((fix) => (
              <li key={fix.title} className="border-t border-white/10 pt-4">
                <p className="text-xs tracking-[0.16em] text-signal">{fix.priority}</p>
                <h4 className="mt-1 text-lg">{fix.title}</h4>
                <p className="mt-1 text-sm text-mute">{fix.why}</p>
                <p className="mt-2 text-sm text-bone">{fix.action}</p>
              </li>
            ))}
          </ol>
        </article>
      </section>

      <section className="rounded-3xl border border-white/10 bg-black/20 p-5">
        <h3 className="font-serif text-2xl">Score breakdown</h3>
        <ul className="mt-3 space-y-2 text-sm">
          {result.deductions.length ? (
            result.deductions.map((item) => (
              <li key={item.id} className="flex gap-3">
                <span className="w-12 shrink-0 font-mono text-signal">−{item.points}</span>
                <span>
                  <span className="text-bone">{item.label}.</span> <span className="text-mute">{item.detail}</span>
                </span>
              </li>
            ))
          ) : (
            <li className="text-mute">No points were deducted.</li>
          )}
        </ul>
        <p className="mt-4 text-xs text-faint">
          Starts at 100. Pre-consent tracking takes 22 off once, then each vendor adds more inside a category cap.
          A broken Reject takes 30. Audited in {(result.durationMs / 1000).toFixed(1)}s.
        </p>
        {!!result.consent.notes.length && (
          <ul className="mt-3 text-xs text-faint">
            {result.consent.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PhaseColumn({
  title,
  summary,
  empty,
}: {
  title: string;
  summary: ScanResult['phases']['pre'] | null;
  empty: string;
}) {
  return (
    <article className="rounded-3xl border border-white/10 bg-panel/80 p-5">
      <h3 className="font-serif text-2xl">{title}</h3>
      {summary ? (
        <p className="mt-1 text-xs text-faint">
          {summary.trackerCount} trackers · {summary.cookieCount} cookies · {summary.fingerprintCount} fingerprint
        </p>
      ) : (
        <p className="mt-3 text-sm text-mute">{empty}</p>
      )}
      <ul className="mt-4 space-y-3">
        {summary?.events.map((event, index) => (
          <li key={`${event.label}-${index}`} className="rail relative text-sm">
            <span className={`dot ${event.kind === 'tracker' ? 'text-signal' : 'text-mute'}`} />
            <p>{event.label}</p>
            <p className="text-xs text-faint">{event.meta}</p>
          </li>
        ))}
        {summary && !summary.events.length && <li className="text-sm text-mute">Quiet in this phase.</li>}
      </ul>
    </article>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-white/10 px-4 py-3">
      <p className="text-xs tracking-[0.14em] text-faint">{label.toUpperCase()}</p>
      <p className="mt-1 font-serif text-4xl leading-none">{value}</p>
      <p className="mt-1 text-xs text-mute">{hint}</p>
    </div>
  );
}

function Download({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} className="rounded-full border border-white/15 px-4 py-2 text-xs tracking-wide text-bone hover:border-signal">
      {children}
    </a>
  );
}

function Pill({ category }: { category: TrackerHit['category'] }) {
  return <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs text-bone">{category}</span>;
}

function Signal({ label, hit }: { label: string; hit: { found: boolean; evidence?: string } }) {
  return (
    <li>
      <p className={hit.found ? 'text-ok' : 'text-signal'}>{hit.found ? 'Found' : 'Not found'} · {label}</p>
      {hit.evidence && <p className="mt-1 text-xs text-faint">{hit.evidence}</p>}
    </li>
  );
}

function toneFor(id: ScanResult['primaryVerdict']['id']) {
  if (id === 'clean') return { text: 'text-ok', border: 'border-ok/40' };
  if (id === 'low-risk' || id === 'broken-reject') return { text: 'text-amberlit', border: 'border-amberlit/40' };
  return { text: 'text-signal', border: 'border-signal/50' };
}
