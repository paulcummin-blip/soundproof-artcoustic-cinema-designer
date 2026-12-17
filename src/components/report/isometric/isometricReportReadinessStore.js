// isometricReportReadinessStore.js
// ---------------------------------------------------------------------------
// A lightweight readiness + failure gate for the report-only isometric render.
//
// The IsometricReportImage component renders a WebGL scene to a PNG data URL
// before the PDF export may run. This store tracks which (projectId, versionId)
// keys have completed their render, are recovering, failed, or are pending, so
// the export gates in RP22Report and RP22ClientReport can wait for the image and
// the dealer can be offered one Retry image action when it cannot be prepared.
//
// Preparation ALWAYS resolves to one of three dealer-visible outcomes:
//   ready       the illustration was prepared.
//   recovering  a temporary failure; the store is retrying automatically, bounded
//               by MAX_AUTO_RECOVERIES.
//   failed      unable to complete: terminal until the dealer retries.
// 'pending' is only the moment before the first attempt reports, and is bounded
// by PREPARATION_TIMEOUT_MS (see expireStalledIsometricPreparation).
//
// Pure external-store pattern (no React import) so it is safe to read from
// useSyncExternalStore in either report page.

export const MAX_AUTO_RECOVERIES = 2;
export const AUTO_RECOVERY_DELAY_MS = 1200;
export const PREPARATION_TIMEOUT_MS = 30000;

/** Failure kinds. Only the first two are temporary and worth an automatic retry. */
export const ISOMETRIC_FAILURE = Object.freeze({
  CONTEXT_LOST: 'context_lost',
  CAPTURE_FAILED: 'capture_failed',
  WEBGL_UNAVAILABLE: 'webgl_unavailable',
  SCENE_UNAVAILABLE: 'scene_unavailable',
  TIMEOUT: 'timeout',
});

const RECOVERABLE = new Set([ISOMETRIC_FAILURE.CONTEXT_LOST, ISOMETRIC_FAILURE.CAPTURE_FAILED]);
const KNOWN_KINDS = new Set(Object.values(ISOMETRIC_FAILURE));

export const isRecoverableIsometricFailure = (kind) => RECOVERABLE.has(kind);

/**
 * Name WHY a preparation attempt failed. Errors raised by our own preparation code
 * carry their kind; anything else (Three.js, the browser) is read from its message.
 * The message itself is never shown to the dealer.
 */
export function classifyIsometricFailure(error) {
  if (error && KNOWN_KINDS.has(error.kind)) return error.kind;
  const text = String(error?.message || error || '').toLowerCase();
  if (/context (was )?lost|context_lost|contextlost/.test(text)) return ISOMETRIC_FAILURE.CONTEXT_LOST;
  if (/webgl|web gl|gl context|getcontext|context creation/.test(text)) return ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE;
  if (/room dimensions|roomdims|no visible geometry/.test(text)) return ISOMETRIC_FAILURE.SCENE_UNAVAILABLE;
  if (/timed out|timeout/.test(text)) return ISOMETRIC_FAILURE.TIMEOUT;
  return ISOMETRIC_FAILURE.CAPTURE_FAILED;
}

const listeners = new Set();

// key -> { status, error, dataUrl, kind, attempts, startedAt, failureSeq, preparationId }
const statusMap = new Map();

// key -> number (incremented to force a re-capture)
const retryCounters = new Map();

// key -> owner id of the one instance currently preparing the image.
const claims = new Map();

let preparationCounter = 0;
const newPreparationId = () => {
  preparationCounter += 1;
  return `illustration-${Date.now().toString(36)}-${preparationCounter}`;
};

function emit() {
  listeners.forEach((fn) => fn());
}

const blank = () => ({
  status: 'pending', error: null, dataUrl: null, kind: null,
  attempts: 0, startedAt: null, failureSeq: 0, preparationId: null,
});

const read = (key) => statusMap.get(key) || null;

function write(key, patch) {
  statusMap.set(key, { ...(read(key) || blank()), ...patch });
  emit();
}

/**
 * Mark the isometric render for one project/version as ready (or not).
 * Setting ready=true also clears any prior failure.
 * Setting ready=false transitions a ready render back to pending (cleanup / re-render).
 */
export function setIsometricReportReady(key, ready) {
  if (!key) return;
  const current = read(key);
  if (ready) {
    if (current?.status !== 'ready') {
      statusMap.set(key, {
        ...(current || blank()), status: 'ready', error: null, kind: null, attempts: 0, startedAt: null,
      });
      emit();
    }
  } else if (current?.status === 'ready') {
    // A stale cleanup must not clear a newer successful render: only a ready key is touched.
    statusMap.set(key, { ...blank(), startedAt: Date.now(), preparationId: current.preparationId });
    emit();
  }
}

/**
 * Terminal failure: the illustration cannot be prepared without the dealer's action.
 * Replaces any prior status so the UI can show the failure and offer Retry image.
 * A repeat of the same failure is a no-op, so one failed preparation is one failure.
 */
export function setIsometricReportFailed(key, error, kind = null) {
  if (!key) return;
  const msg = String(error?.message || error || 'Isometric image capture failed');
  const failureKind = KNOWN_KINDS.has(kind) ? kind : classifyIsometricFailure(error);
  const current = read(key);
  if (current?.status === 'failed' && current.error === msg && current.kind === failureKind) return;
  write(key, {
    status: 'failed', error: msg, kind: failureKind, dataUrl: null,
    failureSeq: (current?.failureSeq || 0) + 1,
    preparationId: current?.preparationId || newPreparationId(),
  });
}

/**
 * One preparation attempt failed. A temporary failure moves to 'recovering' while
 * automatic attempts remain; everything else (and the last attempt) is terminal.
 * Returns { outcome: 'recovering' | 'failed', kind, attempts }.
 */
export function recordIsometricAttemptFailure(key, error) {
  const kind = classifyIsometricFailure(error);
  if (!key) return { outcome: 'failed', kind, attempts: 1 };
  const current = read(key);
  // Already terminal (for example the preparation timeout): a late result never reopens it.
  if (current?.status === 'failed') return { outcome: 'failed', kind: current.kind, attempts: current.attempts || 0 };
  const attempts = (current?.attempts || 0) + 1;
  if (isRecoverableIsometricFailure(kind) && attempts <= MAX_AUTO_RECOVERIES) {
    write(key, {
      status: 'recovering', error: String(error?.message || error || ''), kind, attempts, dataUrl: null,
      preparationId: current?.preparationId || newPreparationId(),
    });
    return { outcome: 'recovering', kind, attempts };
  }
  setIsometricReportFailed(key, error, kind);
  write(key, { attempts });
  return { outcome: 'failed', kind, attempts };
}

/** Run the next automatic recovery attempt (only while recovering). */
export function bumpIsometricAutoRetry(key) {
  if (!key || read(key)?.status !== 'recovering') return false;
  retryCounters.set(key, (retryCounters.get(key) || 0) + 1);
  emit();
  return true;
}

/**
 * Store the captured PNG data URL for one key. Called by IsometricReportImage
 * after a successful capture so the display page can read it from the store.
 */
export function setIsometricReportDataUrl(key, dataUrl) {
  if (!key) return;
  const current = read(key);
  if (current?.dataUrl !== dataUrl) {
    statusMap.set(key, { ...(current || blank()), status: current?.status || 'pending', error: current?.error || null, dataUrl });
    emit();
  }
}

/**
 * The dealer's Retry image: a fresh preparation. Only the illustration is retried:
 * the saved report, engineering and any registered document are never touched here.
 */
export function requestIsometricRetry(key) {
  if (!key) return;
  statusMap.set(key, { ...blank(), startedAt: Date.now(), preparationId: newPreparationId() });
  retryCounters.set(key, (retryCounters.get(key) || 0) + 1);
  emit();
}

/** Note when this preparation began, once, so a stalled preparation can be bounded. */
export function startIsometricPreparation(key) {
  if (!key) return;
  const current = read(key);
  if (current && current.status !== 'pending' && current.status !== 'recovering') return;
  if (current?.startedAt && current.preparationId) return;
  statusMap.set(key, {
    ...(current || blank()), startedAt: current?.startedAt || Date.now(),
    preparationId: current?.preparationId || newPreparationId(),
  });
}

/** Milliseconds left before a preparation still pending/recovering is declared stalled. */
export function isometricPreparationRemainingMs(key, now = Date.now(), timeoutMs = PREPARATION_TIMEOUT_MS) {
  const current = read(key);
  if (!current || (current.status !== 'pending' && current.status !== 'recovering') || !current.startedAt) return null;
  return Math.max(0, timeoutMs - (now - current.startedAt));
}

/**
 * Resolve a preparation that has not finished within the timeout to a terminal,
 * actionable failure, so the report can never wait indefinitely. Returns true when
 * it expired a stalled preparation.
 */
export function expireStalledIsometricPreparation(key, now = Date.now(), timeoutMs = PREPARATION_TIMEOUT_MS) {
  const remaining = isometricPreparationRemainingMs(key, now, timeoutMs);
  if (remaining === null || remaining > 0) return false;
  const error = Object.assign(new Error('Illustration preparation did not finish in time.'), { kind: ISOMETRIC_FAILURE.TIMEOUT });
  setIsometricReportFailed(key, error, ISOMETRIC_FAILURE.TIMEOUT);
  return true;
}

/** Claim the preparation for one component instance. Only one instance prepares an image. */
export function claimIsometricPreparation(key, owner) {
  if (!key) return false;
  const held = claims.get(key);
  if (held && held !== owner) return false;
  if (!held) { claims.set(key, owner); emit(); }
  return true;
}

export function releaseIsometricPreparation(key, owner) {
  if (!key || claims.get(key) !== owner) return;
  claims.delete(key);
  emit();
}

/** The instance currently preparing the image, or null. */
export function isometricPreparationOwner(key) {
  return key ? claims.get(key) || null : null;
}

/** Whether the isometric render for one project/version is ready. */
export function isometricReportReady(key) {
  if (!key) return false;
  return read(key)?.status === 'ready';
}

/** The status string for one key: 'pending' | 'recovering' | 'ready' | 'failed'. */
export function isometricReportStatus(key) {
  if (!key) return 'pending';
  return read(key)?.status || 'pending';
}

/** True while the image is still being prepared (first attempt or automatic recovery). */
export function isometricReportPreparing(key) {
  const status = isometricReportStatus(key);
  return status === 'pending' || status === 'recovering';
}

/** The error message for a failed render, or null. Diagnostic only; never shown to the dealer. */
export function isometricReportError(key) {
  if (!key) return null;
  return read(key)?.error || null;
}

/** The failure kind of a failed (or recovering) render, or null. */
export function isometricReportFailureKind(key) {
  if (!key) return null;
  return read(key)?.kind || null;
}

/** Counts each distinct terminal failure of one key; used to report it exactly once. */
export function isometricFailureSeq(key) {
  if (!key) return 0;
  return read(key)?.failureSeq || 0;
}

/** Identity of the current preparation attempt (stable until the dealer retries). */
export function isometricPreparationId(key) {
  if (!key) return null;
  return read(key)?.preparationId || null;
}

/** Automatic attempts that have failed so far in this preparation. */
export function isometricAttemptCount(key) {
  if (!key) return 0;
  return read(key)?.attempts || 0;
}

/** The retry nonce for one key (changes on each retry or automatic recovery). */
export function isometricRetryNonce(key) {
  if (!key) return 0;
  return retryCounters.get(key) || 0;
}

/** The captured PNG data URL for one key, or null if not yet captured. */
export function isometricReportDataUrl(key) {
  if (!key) return null;
  return read(key)?.dataUrl || null;
}

/** Subscribe to readiness/failure/retry changes (useSyncExternalStore compatible). */
export function subscribeIsometricReportReady(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Clear all readiness (used when the report page unmounts or changes project). */
export function clearIsometricReportReadiness() {
  if (statusMap.size === 0 && retryCounters.size === 0 && claims.size === 0) return;
  statusMap.clear();
  retryCounters.clear();
  claims.clear();
  emit();
}