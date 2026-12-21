// REPORT-08A — the browser-yield policy behind the sliced style copy.
//
// The copy is html2canvas's own copy, made in short measured slices. What is
// verified here is only WHEN the script pauses and what it waits for:
//
//   · most slices hand the turn back through a MessageChannel task;
//   · a slice that is due a painted frame waits for one, so the generation screen
//     and its elapsed timer stay live;
//   · a tab that is not painting cannot produce a frame, so it never waits for
//     one — which is the whole difference between the same document copying in a
//     few seconds and copying in tens of seconds.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FRAME_WAIT_TIMEOUT_MS,
  MACROTASK_EVERY_MS,
  canPaint,
  handTurnBack,
  yieldToBrowser,
} from '../src/components/library/browserYield.js';

const noFrame = () => {};

test('the painted-frame cadence stays well inside the freeze budget', () => {
  // A gap of 250 ms or more between frames is what counts as a freeze
  // (FRAME_GAP_MS in exportDiagnostics.js). The copy must never approach it.
  assert.equal(MACROTASK_EVERY_MS, 100);
  assert.ok(MACROTASK_EVERY_MS < 250, 'the copy must paint more often than the freeze threshold');
  assert.ok(FRAME_WAIT_TIMEOUT_MS <= MACROTASK_EVERY_MS, 'a frame is never waited for longer than the cadence');
});

test('a hidden tab is known not to paint', () => {
  assert.equal(canPaint('hidden'), false);
  assert.equal(canPaint('visible'), true);
});

test('a slice that is not due a frame hands the turn back without asking for one', async () => {
  let frames = 0;
  await yieldToBrowser(false, {
    visibilityState: 'visible',
    requestFrame: () => { frames += 1; },
    timeoutMs: 5,
  });
  assert.equal(frames, 0, 'no frame is requested between cadence points');
});

test('a hidden tab never waits for a frame, even when one is due', async () => {
  let frames = 0;
  const started = Date.now();
  await yieldToBrowser(true, {
    visibilityState: 'hidden',
    requestFrame: () => { frames += 1; },
    timeoutMs: 5000,
  });
  assert.equal(frames, 0, 'a tab that cannot paint is not asked to');
  assert.ok(Date.now() - started < 1000, 'the copy continues instead of paying the frame timeout');
});

test('a visible tab waits for the frame that is actually delivered', async () => {
  let frames = 0;
  let framesResolved = 0;
  await yieldToBrowser(true, {
    visibilityState: 'visible',
    requestFrame: (callback) => { frames += 1; setTimeout(() => { framesResolved += 1; callback(); }, 1); },
    timeoutMs: 5000,
  });
  assert.equal(frames, 1, 'exactly one frame is requested');
  assert.equal(framesResolved, 1, 'the delivered frame is what resumed the copy');
});

test('a visible tab whose frames stop arriving resumes on the timeout rather than stalling', async () => {
  const started = Date.now();
  await yieldToBrowser(true, {
    visibilityState: 'visible',
    requestFrame: noFrame, // Safari not compositing this window: no frame ever arrives
    timeoutMs: 20,
  });
  const elapsed = Date.now() - started;
  assert.ok(elapsed >= 15, 'the timeout is what resumed the copy');
  assert.ok(elapsed < 1000, 'the copy is never left waiting');
});

test('the copy is resumed exactly once when a frame arrives and the timeout also fires', async () => {
  let resumes = 0;
  await new Promise((resolve) => {
    // A frame that arrives just before the timeout, and a timeout that still
    // fires afterwards: the guard must let the copy continue only once.
    yieldToBrowser(true, {
      visibilityState: 'visible',
      requestFrame: (callback) => setTimeout(callback, 1),
      timeoutMs: 5,
    }).then(() => { resumes += 1; resolve(); });
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(resumes, 1, 'one slice is resumed once');
});

test('handing the turn back resolves without a frame', async () => {
  await handTurnBack();
  assert.ok(true);
});