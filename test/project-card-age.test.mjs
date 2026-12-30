import test from 'node:test';
import assert from 'node:assert/strict';
import { formatProjectCardAge } from '../src/components/utils/projectAge.js';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const created = Date.UTC(2026, 0, 1);
const stamp = new Date(created).toISOString();

for (const [elapsed, expected] of [
  [0, 'Just now'], [minute - 1, 'Just now'], [minute, '1 min'],
  [2 * minute - 1, '1 min'], [2 * minute, '2 mins'], [hour - 1, '59 mins'],
  [hour, '1 hr 0 mins'], [hour + minute, '1 hr 1 min'], [hour + 2 * minute, '1 hr 2 mins'],
  [2 * hour - 1, '1 hr 59 mins'], [2 * hour, '2 hrs 0 mins'], [2 * hour + minute, '2 hrs 1 min'],
  [3 * hour - 1, '2 hrs 59 mins'], [3 * hour, '3 hrs'], [4 * hour - 1, '3 hrs'],
  [day - 1, '23 hrs'], [day, '1 day'], [2 * day - 1, '1 day'], [2 * day, '2 days'],
]) {
  test(`card age at ${elapsed} ms is ${expected}`, () => {
    assert.equal(formatProjectCardAge(stamp, created + elapsed), expected);
  });
}

test('missing or invalid creation time is omitted', () => {
  for (const value of [null, undefined, '', 'not-a-date']) {
    assert.equal(formatProjectCardAge(value, created), null);
  }
});