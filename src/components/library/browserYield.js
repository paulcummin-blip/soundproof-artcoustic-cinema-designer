/**
 * browserYield.js
 * ---------------
 * REPORT-08A. How a long, sliced copy hands the browser a turn.
 *
 * The copy itself is html2canvas's own copy, made in short measured slices. What
 * this module decides is only WHEN the script pauses, and what it waits for:
 *
 *   · most slices hand the turn back through a MessageChannel task, which is
 *     cheap and lets the script continue;
 *   · once every MACROTASK_EVERY_MS of work it waits for a painted frame, so the
 *     page keeps painting and the generation screen and its elapsed timer stay
 *     live.
 *
 * A tab that is not painting cannot produce a frame. Waiting for one there costs
 * the full fallback timeout on every slice, which is why the same document could
 * copy several times slower in a background tab than in a visible one. Such a
 * tab hands the turn back without waiting.
 *
 * Pure timing: no copying, no DOM writes. Every browser dependency is injectable
 * so the policy can be verified without a browser.
 */

/** How much copying may run between two painted frames. */
export const MACROTASK_EVERY_MS = 100;

/**
 * The longest a painted frame is waited for. Safari can stop delivering frames to
 * a window it is not compositing even while the document reports itself visible,
 * so the copy always continues.
 */
export const FRAME_WAIT_TIMEOUT_MS = 50;

/** Hand the turn back without asking for a frame. */
export function handTurnBack() {
  if (typeof MessageChannel === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
    channel.port2.postMessage(0);
  });
}

/** True when the tab is expected to paint a frame at all. */
export function canPaint(visibilityState) {
  return visibilityState !== 'hidden';
}

/**
 * Yield once.
 *
 * @param {boolean} macrotask  true when this slice is due a painted frame
 * @param {Object}  [env]      injected browser surface, for verification
 * @returns {Promise<void>}    resolves when the turn has been handed back
 */
export function yieldToBrowser(macrotask, {
  visibilityState = typeof document !== 'undefined' ? document.visibilityState : 'visible',
  requestFrame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null,
  schedule = (fn, ms) => setTimeout(fn, ms),
  timeoutMs = FRAME_WAIT_TIMEOUT_MS,
} = {}) {
  if (!macrotask || !canPaint(visibilityState)) return handTurnBack();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => { if (!settled) { settled = true; resolve(); } };
    if (requestFrame) requestFrame(() => schedule(done, 0));
    schedule(done, timeoutMs);
  });
}

export default yieldToBrowser;