/** Hidden capture frames may never receive animation callbacks. */
export function waitForCapturePaint(win, maxWaitMs = 250) {
  return new Promise((resolve) => {
    let first = null;
    let second = null;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (first !== null) win?.cancelAnimationFrame?.(first);
      if (second !== null) win?.cancelAnimationFrame?.(second);
      resolve();
    };
    const timer = setTimeout(finish, maxWaitMs);
    if (!win?.requestAnimationFrame) return;
    first = win.requestAnimationFrame(() => {
      if (settled) return;
      second = win.requestAnimationFrame(finish);
    });
  });
}

/**
 * Bound capture, before any upload starts. An expired capture can never return
 * bytes to the storage caller, even if its renderer completes later.
 */
export const REPORT_GRACE_MS = 60000;
export const reportGrace = bodyClass => bodyClass === 'client-report-printing' ? REPORT_GRACE_MS : 0;
export async function withCaptureDeadline(operation, timeoutMs = 120000, graceMs = 0) {
  let lastCompleted = null;
  function notePage(total) {
    if (total >= 24) lastCompleted = performance.now();
  }
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => operation(controller.signal, notePage)),
      new Promise((_, reject) => {
        timer = setTimeout(function expire() {
          // A long report may finish rasterising just as the original limit
          // expires. Allow one bounded extension only on recent page progress.
          if (graceMs > 0 && lastCompleted !== null && performance.now() - lastCompleted < 30000) {
            const extra = Math.min(graceMs, REPORT_GRACE_MS);
            graceMs = 0;
            timer = setTimeout(expire, extra);
            return;
          }
          const error = new Error('PDF capture timed out before upload. Retry the document generation.');
          error.captureDiagnostics = { operation: 'capture_timeout' };
          controller.abort(error);
          reject(error);
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
