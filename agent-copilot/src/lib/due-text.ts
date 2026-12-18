import { formatDate } from './dates.ts';

/** "8:12 AM" on the same day, otherwise "Sun, Dec 13". Takes local time such as 2026-12-14T08:12. */
export function mailTime(at: string, today: string): string {
  const [date, time] = at.split('T');
  if (date !== today) return formatDate(date, false);
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export const dueText = (days: number) =>
  days < 0 ? `${-days} ${days === -1 ? 'day' : 'days'} overdue` : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `In ${days} days`;

export const STAGE_LABELS: Record<string, string> = {
  active_search: 'Searching', listed: 'Listed', under_contract: 'Under contract', closed: 'Closed', cancelled: 'Cancelled',
};
