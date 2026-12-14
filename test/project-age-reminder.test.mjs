import test from 'node:test';
import assert from 'node:assert/strict';
import { getAgeDays, isAgeReviewDue, nextAgeReviewMilestone } from '../src/components/utils/projectAge.js';

const DAY = 86400000;
const created = Date.UTC(2026, 0, 1);
const at = (days) => created + days * DAY;
const due = (age, reviewedAtAge) =>
  isAgeReviewDue(age, reviewedAtAge == null ? null : new Date(at(reviewedAtAge)).toISOString(), created);

test('first reminder is at 200 days of project age, not before', () => {
  assert.equal(due(0), false);
  assert.equal(due(199), false);
  assert.equal(due(200), true);
  assert.equal(due(250), true);
});

test('Keep Live at 200 moves the next reminder to 300, then 400, 500 ... every 100 days', () => {
  assert.equal(nextAgeReviewMilestone(created, new Date(at(200)).toISOString()), 300);
  assert.equal(due(299, 200), false);
  assert.equal(due(300, 200), true);
  assert.equal(due(399, 300), false);
  assert.equal(due(400, 300), true);
  assert.equal(due(499, 400), false);
  assert.equal(due(500, 400), true);
  assert.equal(due(1099, 1000), false);
  assert.equal(due(1100, 1000), true);
});

test('a late Keep Live acknowledges the milestone it passed, so the schedule stays on 100-day milestones', () => {
  assert.equal(nextAgeReviewMilestone(created, new Date(at(340)).toISOString()), 400);
  assert.equal(due(399, 340), false);
  assert.equal(due(400, 340), true);
  // Not "100 days after the review" (which would be 440).
  assert.equal(nextAgeReviewMilestone(created, new Date(at(250)).toISOString()), 300);
});

test('the reminder does not reappear after Keep Live on reload, other device or new session', () => {
  const stamp = new Date(at(205)).toISOString(); // the only thing persisted, on the project record
  for (const age of [205, 206, 250, 299]) assert.equal(isAgeReviewDue(age, stamp, created), false);
});

test('acknowledged-age stamp earlier than 200 never brings the first reminder forward', () => {
  assert.equal(nextAgeReviewMilestone(created, new Date(at(50)).toISOString()), 200);
  assert.equal(due(199, 50), false);
  assert.equal(due(200, 50), true);
});

test('missing or invalid data fails safe', () => {
  assert.equal(isAgeReviewDue(null, null, created), false);
  assert.equal(isAgeReviewDue(250, 'not-a-date', created), true);
  assert.equal(isAgeReviewDue(250, new Date(at(205)).toISOString(), null), true);
  assert.equal(getAgeDays(null), null);
});