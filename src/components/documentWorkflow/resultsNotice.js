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
  outcome = null,
} = {}) {
  if (loading) return notice(checkedOnce ? RESULTS_NOTICE.CHECKING : RESULTS_NOTICE.LOADING,
    checkedOnce ? RESULTS_MESSAGE.CHECKING : RESULTS_MESSAGE.LOADING);
  if (calculating) return notice(RESULTS_NOTICE.UPDATING, RESULTS_MESSAGE.UPDATING);
  if (verificationError || designChanged) {
    if (recovery === 'exhausted') {
      return notice(RESULTS_NOTICE.NEEDS_UPDATE, recoveryMessage(verificationError || (designChanged ? 'DESIGN_CHANGED' : null), outcome), designChanged ? RESULTS_MESSAGE.UPDATE_ACTION : 'Check again');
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
export function recoveryMessage(error, outcome) {
  if (outcome === 'cancelled') return 'The update stopped before the results were saved. Let the design finish saving, then try again.';
  if (outcome === 'checked' && error === 'DESIGN_CHANGED') return 'The update finished, but the saved results still don’t match this design. Reopen this version to check the latest changes.';
  if (outcome === 'refused') return 'The update couldn’t start. Check Bass Performance under Subwoofer Design for any missing results.';
  if (outcome === 'failed') return 'The updated results couldn’t be saved. Check your connection and try again.';
  if (outcome === 'timeout') return 'The update hasn’t been confirmed. Check Bass Performance under Subwoofer Design before trying again.';
  if (error === 'DESIGN_CHANGED') return 'The saved results are for an earlier design. Update them before creating new documents.';
  if (error === 'missing') return 'The saved results for this version are missing. Check Bass Performance under Subwoofer Design.';
  if (error === 'incomplete') return 'The saved results are incomplete. Check Bass Performance and Live RP22 Analysis.';
  if (error === 'ownership_conflict') return 'The saved results and this project have different account records. Ask your administrator to check project ownership (HEALTH-23), then select Check again. You do not need to edit the design.';
  if (error === 'selection_conflict') return 'We couldn’t verify the saved results for this version. Select Check again. If this continues, contact support with the project and version name.';
  if (error === 'pointer_changed') return 'The saved results changed during verification. Select Check again to load the latest results.';
  if (/HTTP 40[13]/.test(error)) return 'Access to the saved results was denied. Check that you’re signed in to the correct account.';
  if (/HTTP 429/.test(error)) return 'Too many requests. Wait a minute before checking again.';
  const http = String(error).match(/HTTP [0-9]{3}/)?.[0];
  const subject = String(error).startsWith('The document') ? 'document list' : 'results for this version';
  return 'We couldn’t verify the ' + subject + (http ? ' (' + http + ')' : '') +
    (outcome === 'checked' ? '. Reopen this version to restore the connection.' : '. Check your connection and try again.');
}
