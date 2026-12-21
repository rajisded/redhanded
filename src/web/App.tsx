import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { ScanJobView, ScanResult } from '../shared/types';
import { SCAN_STAGES } from '../shared/stages';
import { AuditResult } from './components/AuditResult';

interface ProgressEvent {
  type: 'progress';
  stage: string;
  message: string;
}

type Phase = 'idle' | 'scanning' | 'done' | 'error';

export function App() {
  const [url, setUrl] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [events, setEvents] = useState<ProgressEvent[]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [scanId, setScanId] = useState<string | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('scan');
    if (!id) return;
    void restore(id);
  }, []);

  async function restore(id: string) {
    setScanId(id);
    setPhase('scanning');
    const response = await fetch(`/api/scans/${id}`);
    if (!response.ok) {
      setPhase('error');
      setError('That audit is no longer on this server.');
      return;
    }
    const job = (await response.json()) as ScanJobView;
    if (job.url) setUrl(job.url);
    if (job.status === 'done' && job.result) {
      setResult(job.result);
      setPhase('done');
      return;
    }
    if (job.status === 'error') {
      setPhase('error');
      setError(job.error || 'The audit failed.');
      return;
    }
    listen(id);
  }

  function listen(id: string) {
    const source = new EventSource(`/api/scans/${id}/events`);
    source.addEventListener('progress', (event) => {
      const data = JSON.parse((event as MessageEvent).data) as ProgressEvent;
      setEvents((current) => [...current, data]);
    });
    source.addEventListener('complete', () => {
      source.close();
      void fetch(`/api/scans/${id}`)
        .then((response) => response.json())
        .then((job: ScanJobView) => {
          if (job.result) {
            setResult(job.result);
            setPhase('done');
          } else {
            setPhase('error');
            setError('The audit finished without a report.');
          }
        });
    });
    source.addEventListener('failed', (event) => {
      source.close();
      const data = JSON.parse((event as MessageEvent).data) as { message?: string };
      setPhase('error');
      setError(data.message || 'The audit failed.');
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPhase('scanning');
    setError('');
    setResult(null);
    setEvents([]);
    const response = await fetch('/api/scans', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const payload = (await response.json()) as { id?: string; error?: string };
    if (!response.ok || !payload.id) {
      setPhase('error');
      setError(payload.error || 'The audit could not start.');
      return;
    }
    setScanId(payload.id);
    window.history.replaceState(null, '', `/?scan=${payload.id}`);
    listen(payload.id);
  }

  const latestMessage = events.at(-1)?.message ?? 'Starting the audit';

  return (
    <div className="relative mx-auto min-h-screen max-w-6xl px-4 pb-16 pt-6 sm:px-6">
      <header className="flex items-center justify-between gap-4">
        <a href="/" className="flex items-center gap-3 text-bone" onClick={() => window.location.assign('/')}>
          <span className="grid h-9 w-9 place-items-center rounded-full border border-signal text-signal font-serif text-lg">R</span>
          <span>
            <span className="block text-xs tracking-[0.22em]">REDHANDED</span>
            <span className="block text-xs text-faint">Pre-consent audit</span>
          </span>
        </a>
        <p className="hidden text-right text-xs text-faint sm:block">
          India locale · en-IN · Asia/Kolkata
          <br />
          Not legal advice
        </p>
      </header>

      {phase !== 'done' && (
        <section className="mx-auto mt-16 max-w-3xl sm:mt-24">
          <p className="text-xs tracking-[0.22em] text-signal">CATCH THE TAGS</p>
          <h1 className="mt-3 font-serif text-5xl leading-[0.95] text-bone sm:text-7xl">
            They fire <span className="italic text-signal">before</span>
            <br /> anyone clicks Accept.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-mute">
            Redhanded opens a site as a first-time visitor, records cookies, storage, tracker calls, and
            fingerprinting, then tests Reject against Accept. Built for owners, agencies, and teams working
            toward India’s DPDP Act 2023 notice and consent duties.
          </p>
          <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-3 sm:flex-row">
            <label className="sr-only" htmlFor="url">
              Website URL
            </label>
            <input
              id="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com"
              spellCheck={false}
              className="h-14 flex-1 rounded-full border border-white/15 bg-black/40 px-5 font-mono text-sm outline-none ring-signal/40 focus:ring-2"
            />
            <button
              type="submit"
              disabled={phase === 'scanning'}
              className="h-14 rounded-full bg-signal px-6 text-sm font-semibold tracking-wide text-white disabled:opacity-60"
            >
              {phase === 'scanning' ? 'Auditing…' : 'Run audit'}
            </button>
          </form>
          <p className="mt-3 text-xs text-faint">Public http and https URLs only. Private and metadata addresses are blocked.</p>
          <ul className="mt-8 flex flex-wrap gap-2 text-xs text-mute">
            {['Cookies', 'Storage', 'Trackers', 'Fingerprinting', 'Reject vs Accept', 'DPDP notice'].map((item) => (
              <li key={item} className="rounded-full border border-white/10 px-3 py-1">
                {item}
              </li>
            ))}
          </ul>
        </section>
      )}

      {phase === 'scanning' && <Progress events={events} message={latestMessage} />}

      {phase === 'error' && (
        <p className="mx-auto mt-8 max-w-3xl rounded-2xl border border-signal/40 bg-signal/10 px-4 py-3 text-sm text-bone">
          {error}
        </p>
      )}

      {phase === 'done' && result && scanId && (
        <div className="mt-10">
          <form onSubmit={onSubmit} className="mb-8 flex flex-col gap-3 sm:flex-row">
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              aria-label="Website URL"
              className="h-12 flex-1 rounded-full border border-white/15 bg-black/40 px-5 font-mono text-sm outline-none focus:ring-2 focus:ring-signal/40"
            />
            <button type="submit" className="h-12 rounded-full bg-signal px-5 text-sm font-semibold text-white">
              Run again
            </button>
          </form>
          <AuditResult result={result} scanId={scanId} />
        </div>
      )}

      <footer className="mx-auto mt-16 max-w-3xl text-xs leading-relaxed text-faint">
        Practical technical guidance for notice and consent readiness. Not a legal opinion and not a determination
        of DPDP compliance. The visit uses an India locale; banners that only appear for EU IP addresses will not
        show up.
      </footer>
    </div>
  );
}

function Progress({ events, message }: { events: ProgressEvent[]; message: string }) {
  const current = useMemo(() => {
    const match = [...events].reverse().find((event) => SCAN_STAGES.some((stage) => stage.id === event.stage));
    return match?.stage ?? 'validate';
  }, [events]);
  const currentIndex = SCAN_STAGES.findIndex((stage) => stage.id === current);

  return (
    <section className="mx-auto mt-10 max-w-3xl rounded-3xl border border-white/10 bg-panel/80 p-5 shadow-card">
      <p className="text-xs tracking-[0.18em] text-faint">LIVE AUDIT</p>
      <p className="mt-2 font-serif text-3xl">{message}</p>
      <ol className="mt-6 space-y-3">
        {SCAN_STAGES.map((stage, index) => {
          const state = index < currentIndex ? 'done' : index === currentIndex ? 'now' : 'wait';
          return (
            <li key={stage.id} className="flex items-center gap-3 text-sm">
              <span
                className={`h-2.5 w-2.5 rounded-full ${state === 'wait' ? 'bg-white/15' : state === 'now' ? 'bg-signal' : 'bg-ok'}`}
              />
              <span className={state === 'wait' ? 'text-faint' : 'text-bone'}>{stage.label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
