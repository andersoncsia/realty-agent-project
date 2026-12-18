import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addBusinessDays, addDays, computeDue, diffDays, isIsoDate } from '../src/lib/dates.ts';

const anchors = { acceptance: '2026-11-28', close: '2026-12-29' };

test('calendar days: the day after the anchor is day 1', () => {
  assert.equal(addDays('2026-11-28', 17), '2026-12-15');
  assert.equal(addDays('2026-12-20', 17), '2027-01-06');   // across the year
  assert.equal(addDays('2028-02-20', 10), '2028-03-01');   // leap year
  assert.equal(addDays('2026-12-29', -5), '2026-12-24');
});

test('business days skip weekends and federal holidays', () => {
  assert.equal(addBusinessDays('2026-11-28', 3), '2026-12-02');  // accepted on a Saturday
  assert.equal(addBusinessDays('2026-11-25', 1), '2026-11-27');  // Thanksgiving
  assert.equal(addBusinessDays('2026-12-24', 1), '2026-12-28');  // Christmas Friday, then weekend
  assert.equal(addBusinessDays('2026-12-31', 1), '2027-01-04');  // New Year's Day
  assert.equal(addBusinessDays('2027-07-02', 1), '2027-07-06');  // July 4 on Sunday, observed Monday
  assert.equal(addBusinessDays('2026-12-28', -1), '2026-12-24');
});

test('contract terms become dates with a readable calculation', () => {
  const loan = computeDue({ type: 'after_acceptance', days: 17, unit: 'calendar' }, anchors);
  assert.equal(loan.due_date, '2026-12-15');
  assert.match(loan.calculation, /17 calendar days/);
  assert.equal(computeDue({ type: 'before_close', days: 5, unit: 'calendar' }, anchors).due_date, '2026-12-24');
  assert.equal(computeDue({ type: 'fixed', date: '2026-12-29' }, anchors).due_date, '2026-12-29');
});

test('a missing anchor gives no date instead of a guess', () => {
  const r = computeDue({ type: 'after_acceptance', days: 17, unit: 'calendar' }, { acceptance: null, close: null });
  assert.equal(r.due_date, null);
  assert.match(r.calculation, /acceptance date/i);
});

test('date validation and differences', () => {
  assert.equal(isIsoDate('2026-02-29'), false);
  assert.equal(isIsoDate('2028-02-29'), true);
  assert.equal(isIsoDate('12/15/2026'), false);
  assert.equal(diffDays('2026-12-14', '2026-12-15'), 1);
  assert.equal(diffDays('2026-03-07', '2026-03-09'), 2);   // across daylight saving
});
