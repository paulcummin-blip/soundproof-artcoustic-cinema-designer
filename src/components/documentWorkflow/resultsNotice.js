/**
 * resultsNotice
 * -------------
 * The ONE vocabulary the dealer sees while saved results are restored,
 * checked, updated or need a hand. It states nothing about fingerprints,
 * verification, publication or retries: those belong in System Health.
 *
 *   Normal opening and restoration  -> Loading…
 *   Existing results being checked  -> Checking results…
 *   Genuine reassessment            -> Updating results…
 *   Verified engineering available  -> Performance Current
 *   Automatic recovery unsuccessful -> Results need updating. + [Update results]
 *
 * Pure: no React, no SDK. It decides only what is said and whether the one
 * working action is offered; it changes no engineering value.
 */

export const RESULTS_MESSAGE = Object.freeze({
  LOADING: 'Loading…',
  CHECKING: 'Checking results…',
  UPDATING: 'Updating results…',
  CURRENT: 'Performance Current',
  NEEDS_UPDATE: 'Results need updating.',
  UPDATE_ACTION: 'Update results',
});

export const RESULTS_NOTICE = Object.freeze({
  LOADING: 'loading',
  CHECKING: 'checking',
  UPDATING: 'updating',
  CURRENT: 'current',
  NEEDS_UPDATE: 'needs_update',
  NONE: 'none',
});

/** Automatic recovery runs quietly for this long before the dealer is asked. */
export const AUTOMATIC_RECOVERY_BUDGET_MS = 20000;

/** Bounded quiet re-checks after a temporary verification failure. */
export const AUTOMATIC_VERIFICATION_RETRY_DELAYS_MS = Object.freeze([1500, 4000]);

/** The delay before the next quiet re-check, or null when the budget is spent. */
export function nextVerificationRetryDelay(attemptsMade = 0) {
  const delay = AUTOMATIC_VERIFICATION_RETRY_DELAYS_MS[attemptsMade];
  return Number.isFinite(delay) ? delay : null;
}

const notice = (kind, message, action = null) => ({ kind, message, action });

/**
 * @param {object} input
 * @param {boolean} input.loading            the saved results are being read
 * @param {boolean} input.checkedOnce        a first read has already settled
 * @param {string|null} input.verificationError  any failed or stale read
 * @param {boolean} input.designChanged      the saved engineering reference is behind the design
 * @param {'idle'|'working'|'exhausted'} input.recovery  automatic recovery progress
 * @param {boolean} input.currentIssue       verified, current engineering is available
 * @param {boolean} input.calculating        a genuine reassessment is running
 */
export function resolveResultsNotice({
  loading = false,
  checkedOnce = false,
  verificationError = null,
  designChanged = false,
  recovery = 'idle',
  currentIssue = false,
  calculating = false,
} = {}) {
  if (loading) return notice(checkedOnce ? RESULTS_NOTICE.CHECKING : RESULTS_NOTICE.LOADING,
    checkedOnce ? RESULTS_MESSAGE.CHECKING : RESULTS_MESSAGE.LOADING);
  if (calculating) return notice(RESULTS_NOTICE.UPDATING, RESULTS_MESSAGE.UPDATING);
  if (verificationError || designChanged) {
    if (recovery === 'exhausted') {
      return notice(RESULTS_NOTICE.NEEDS_UPDATE, RESULTS_MESSAGE.NEEDS_UPDATE, RESULTS_MESSAGE.UPDATE_ACTION);
    }
    // Automatic recovery is still within its budget: never a warning.
    return designChanged
      ? notice(RESULTS_NOTICE.UPDATING, RESULTS_MESSAGE.UPDATING)
      : notice(RESULTS_NOTICE.CHECKING, RESULTS_MESSAGE.CHECKING);
  }
  if (currentIssue) return notice(RESULTS_NOTICE.CURRENT, RESULTS_MESSAGE.CURRENT);
  return notice(RESULTS_NOTICE.NONE, null);
}

export default resolveResultsNotice;