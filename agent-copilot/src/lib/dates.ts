// Contract dates are plain ISO strings ("2026-12-15"). They have no time zone, so no Date objects leave this file.
//
// ASSUMPTIONS that a licensed agent must confirm against the team's RPA version before real use:
//   - the day after the anchor date is day 1
//   - calendar-day deadlines are NOT moved when they land on a weekend (the earlier, safer reading)
//   - business days exclude weekends and federal holidays (observed dates)

export type Unit = 'calendar' | 'business';
export type Term =
  | { type: 'after_acceptance'; days: number; unit: Unit }
  | { type: 'before_close'; days: number; unit: Unit }
  | { type: 'fixed'; date: string };
export type Anchors = { acceptance: string | null; close: string | null };

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function isIsoDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toMs(s)) && toIso(toMs(s)) === s;
}

export const addDays = (iso: string, n: number) => toIso(toMs(iso) + n * DAY);
export const diffDays = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY);
const weekday = (iso: string) => new Date(toMs(iso)).getUTCDay();

function nthWeekday(year: number, month: number, day: number, n: number): string {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  return addDays(first, ((day - weekday(first) + 7) % 7) + (n - 1) * 7);
}

function isFederalHoliday(iso: string): boolean {
  const year = Number(iso.slice(0, 4));
  const observed = (date: string) =>
    weekday(date) === 6 ? addDays(date, -1) : weekday(date) === 0 ? addDays(date, 1) : date;
  const may31 = `${year}-05-31`;
  return [
    observed(`${year}-01-01`), observed(`${year + 1}-01-01`), observed(`${year}-06-19`), observed(`${year}-07-04`),
    observed(`${year}-11-11`), observed(`${year}-12-25`),
    nthWeekday(year, 1, 1, 3), nthWeekday(year, 2, 1, 3), addDays(may31, -((weekday(may31) + 6) % 7)),
    nthWeekday(year, 9, 1, 1), nthWeekday(year, 10, 1, 2), nthWeekday(year, 11, 4, 4),
  ].includes(iso);
}

export function addBusinessDays(iso: string, n: number): string {
  const step = Math.sign(n);
  let date = iso;
  for (let left = Math.abs(n); left > 0; ) {
    date = addDays(date, step);
    if (weekday(date) !== 0 && weekday(date) !== 6 && !isFederalHoliday(date)) left--;
  }
  return date;
}

export function formatDate(iso: string, withYear = true): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}),
  }).format(toMs(iso));
}

export function computeDue(term: Term, anchors: Anchors): { due_date: string | null; calculation: string } {
  if (term.type === 'fixed') return { due_date: term.date, calculation: 'Date written in the document' };
  const after = term.type === 'after_acceptance';
  const anchor = after ? anchors.acceptance : anchors.close;
  const name = after ? 'acceptance date' : 'closing date';
  if (!anchor) return { due_date: null, calculation: `Waiting for the ${name}` };
  const days = after ? term.days : -term.days;
  const due_date = term.unit === 'business' ? addBusinessDays(anchor, days) : addDays(anchor, days);
  return {
    due_date,
    calculation: `${formatDate(anchor, false)} (${name}) ${after ? '+' : '−'} ${term.days} ${term.unit} days`,
  };
}
