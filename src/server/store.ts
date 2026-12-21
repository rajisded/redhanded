import { randomBytes } from 'node:crypto';
import type { ScanResult } from '../shared/types.js';

export type ScanEvent =
  | { type: 'progress'; stage: string; message: string }
  | { type: 'complete' }
  | { type: 'failed'; message: string };

export interface ScanJob {
  id: string;
  url: string;
  status: 'running' | 'done' | 'error';
  events: ScanEvent[];
  result?: ScanResult;
  error?: string;
  listeners: Set<(event: ScanEvent) => void>;
  createdAt: number;
}

const jobs = new Map<string, ScanJob>();
const MAX_JOBS = 40;

export function createJob(url: string): ScanJob {
  const id = randomBytes(8).toString('hex');
  const job: ScanJob = {
    id,
    url,
    status: 'running',
    events: [],
    listeners: new Set(),
    createdAt: Date.now(),
  };
  jobs.set(id, job);
  trimJobs();
  return job;
}

export function getJob(id: string): ScanJob | undefined {
  return jobs.get(id);
}

export function pushEvent(id: string, event: ScanEvent) {
  const job = jobs.get(id);
  if (!job) return;
  job.events.push(event);
  for (const listener of job.listeners) listener(event);
}

export function completeJob(id: string, result: ScanResult) {
  const job = jobs.get(id);
  if (!job) return;
  result.id = id;
  job.result = result;
  job.status = 'done';
}

export function failJob(id: string, message: string) {
  const job = jobs.get(id);
  if (!job) return;
  job.status = 'error';
  job.error = message;
}

export function subscribe(id: string, listener: (event: ScanEvent) => void): () => void {
  const job = jobs.get(id);
  if (!job) return () => undefined;
  job.listeners.add(listener);
  return () => job.listeners.delete(listener);
}

function trimJobs() {
  const stale = [...jobs.values()].sort((a, b) => a.createdAt - b.createdAt);
  while (jobs.size > MAX_JOBS && stale.length) {
    const oldest = stale.shift();
    if (oldest && oldest.status !== 'running') jobs.delete(oldest.id);
    else break;
  }
}
