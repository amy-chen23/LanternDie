import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentKillStreak } from '../lib/kill-streak.ts';

const now = new Date(2026, 11, 8, 12);
const submission = (year, month, day, overrides = {}) => ({
  created_at: new Date(year, month - 1, day, 12).toISOString(), workflow_status: 'published', verified_kills: 3, ...overrides,
});

test('three boxes earn three kills but one activity day; duplicate daily posts do not inflate the streak', () => {
  assert.equal(currentKillStreak([submission(2026, 12, 8), submission(2026, 12, 8), submission(2026, 12, 7), submission(2026, 12, 6)], now), 3);
});
test('yesterday keeps the run alive; missing both today and yesterday expires it', () => {
  assert.equal(currentKillStreak([submission(2026, 12, 7), submission(2026, 12, 6)], now), 2);
  assert.equal(currentKillStreak([submission(2026, 12, 6)], now), 0);
});
test('uncredited, pending, rejected, malformed and future submissions cannot extend a run', () => {
  assert.equal(currentKillStreak([
    submission(2026, 12, 8, { workflow_status: 'pending_detection' }),
    submission(2026, 12, 7, { workflow_status: 'rejected' }),
    submission(2026, 12, 7, { verified_kills: 0 }),
    submission(2026, 12, 7, { verified_kills: -1 }),
    submission(2026, 12, 7, { verified_kills: 1.5 }),
    submission(2026, 12, 7, { created_at: 'invalid' }),
    submission(2026, 12, 9),
  ], now), 0);
});
test('runs cross month, year, leap-day and daylight-saving boundaries using local calendar days', () => {
  for (const [date, reports] of [
    [new Date(2027, 0, 1, 12), [submission(2027, 1, 1), submission(2026, 12, 31)]],
    [new Date(2028, 2, 1, 12), [submission(2028, 3, 1), submission(2028, 2, 29), submission(2028, 2, 28)]],
    [new Date(2026, 2, 9, 12), [submission(2026, 3, 9), submission(2026, 3, 8), submission(2026, 3, 7)]],
  ]) assert.equal(currentKillStreak(reports, date), reports.length);
});
test('activity follows upload timestamp rather than backdated observation or detection completion', () => {
  assert.equal(currentKillStreak([submission(2026, 12, 8, { observed_on: '2026-11-01', published_at: '2026-12-10T00:00:00Z' })], now), 1);
});
