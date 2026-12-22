import { endOfDayISO, startOfDayISO } from './dates';

export const HISTORY_PAGE_SIZE = 25;

// Builds the query string shared by the History table and the CSV export.
// filters = { sensor, from, to } where from and to are "YYYY-MM-DD" (or empty for no limit).
export function buildHistoryQuery({ sensor, from, to }, extra = {}) {
  const params = new URLSearchParams();
  if (sensor) params.set('sensor', sensor);
  if (from) params.set('from', startOfDayISO(from));
  if (to) params.set('to', endOfDayISO(to));
  for (const [key, value] of Object.entries(extra)) params.set(key, String(value));
  return params.toString();
}
