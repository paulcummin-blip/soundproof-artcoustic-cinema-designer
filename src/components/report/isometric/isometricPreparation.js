// isometricPreparation.js
// ---------------------------------------------------------------------------
// The decisions around preparing the report's 3D illustration, kept out of the
// React component so they can be tested: the WebGL support probe, the dealer's
// wording for each outcome, and the bounded handling of one failed attempt.

import {
  AUTO_RECOVERY_DELAY_MS,
  ISOMETRIC_FAILURE,
  recordIsometricAttemptFailure,
} from './isometricReportReadinessStore.js';

export const ILLUSTRATION_FAILED_MESSAGE = 'The 3D illustration could not be prepared.';
export const ILLUSTRATION_WEBGL_MESSAGE =
  'The 3D illustration needs a browser that supports hardware-accelerated 3D graphics. Enable hardware acceleration or open the report in a different browser, then retry.';
export const RETRY_IMAGE_LABEL = 'Retry image';

/** The one sentence a dealer reads for a failed illustration. Never an internal error. */
export function illustrationFailureMessage(kind) {
  return kind === ISOMETRIC_FAILURE.WEBGL_UNAVAILABLE ? ILLUSTRATION_WEBGL_MESSAGE : ILLUSTRATION_FAILED_MESSAGE;
}

/**
 * Confirm the browser can create a WebGL context at all, with one throwaway canvas
 * that is released immediately. When it cannot, the failure is confirmed up front
 * and no renderer is ever constructed, so an unsupported browser is never asked
 * to create a context repeatedly.
 */
export function probeWebGlSupport(createCanvas = () => document.createElement('canvas')) {
  let canvas;
  try {
    canvas = createCanvas();
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return false;
    try { gl.getExtension?.('WEBGL_lose_context')?.loseContext?.(); } catch { /* released with the canvas */ }
    return true;
  } catch {
    return false;
  }
}

/** An error carrying its failure kind, so the store never has to read a message. */
export function illustrationError(kind, message) {
  return Object.assign(new Error(message), { kind });
}

/**
 * Settle one failed attempt. Returns what the caller must do next:
 *   { outcome: 'recovering', delayMs }  schedule the next automatic attempt
 *   { outcome: 'failed' }               nothing more: the dealer is offered Retry image
 */
export function settleIllustrationAttemptFailure(key, error) {
  const result = recordIsometricAttemptFailure(key, error);
  return result.outcome === 'recovering'
    ? { ...result, delayMs: AUTO_RECOVERY_DELAY_MS }
    : result;
}