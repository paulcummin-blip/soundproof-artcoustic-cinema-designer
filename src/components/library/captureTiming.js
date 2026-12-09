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
export async function withCaptureDeadline(operation, timeoutMs = 120000, { idleMs } = {}) {
  const controller = new AbortController();
  let deadline;
  let idle;
  let expire;
  const timedOut = new Promise((_, reject) => {
    expire = () => {
      const error = new Error('PDF capture timed out before upload. Retry the document generation.');
      error.captureDiagnostics = { operation: 'capture_timeout' };
      controller.abort(error);
      reject(error);
    };
    deadline = setTimeout(expire, timeoutMs);
  });
  const markProgress = () => {
    controller.signal.throwIfAborted();
    if (!idleMs) return;
    clearTimeout(idle);
    idle = setTimeout(expire, idleMs);
  };
  markProgress();
  try {
    return await Promise.race([Promise.resolve().then(() => operation(controller.signal, markProgress)), timedOut]);
  } finally {
    clearTimeout(deadline);
    clearTimeout(idle);
  }
}
