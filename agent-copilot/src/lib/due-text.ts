export const dueText = (days: number) =>
  days < 0 ? `${-days} ${days === -1 ? 'day' : 'days'} overdue` : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `In ${days} days`;

export const STAGE_LABELS: Record<string, string> = {
  active_search: 'Searching', listed: 'Listed', under_contract: 'Under contract', closed: 'Closed', cancelled: 'Cancelled',
};
