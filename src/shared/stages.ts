export const SCAN_STAGES = [
  { id: 'validate', label: 'Checking the URL' },
  { id: 'browser', label: 'Opening a fresh browser' },
  { id: 'pre', label: 'Loading as a first-time visitor' },
  { id: 'consent', label: 'Looking for a consent banner' },
  { id: 'reject', label: 'Testing Reject' },
  { id: 'accept', label: 'Testing Accept' },
  { id: 'policy', label: 'Reading the privacy policy' },
  { id: 'score', label: 'Scoring and writing the fix list' },
] as const;

export type StageId = (typeof SCAN_STAGES)[number]['id'];
