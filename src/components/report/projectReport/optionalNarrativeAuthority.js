/**
 * optionalNarrativeAuthority.js
 * -----------------------------
 * Decides when a refused Astra narrative is genuinely OPTIONAL for the Technical
 * Report.
 *
 * The report always carries its own deterministic Design Intent (see
 * designIntentAuthority.js). The Astra narrative is a separate enhancement that a
 * login must be enabled for. When the writer is simply not enabled for the login,
 * nothing was attempted: no evidence was read, no provider was called, and no draft
 * was produced or rejected. That is the only outcome treated as optional here.
 *
 * Every other failure keeps its existing blocking behaviour: a provider failure, a
 * draft that failed validation, a narrative that could not be read back, a design
 * context that could not be verified, or a saved report that could not be loaded.
 * Those are verification or recovery states, not eligibility, and are never bypassed.
 *
 * Pure: no React, no DOM, no side effects.
 */

/** The backend refusal code for "the writer is not enabled for this login". */
export const NARRATIVE_NOT_ENABLED_CODE = 'writer_flag_off';

/**
 * The status the report page hands to the summary when the narrative is not
 * enabled for this login, so the deterministic Design Intent is shown and the
 * designer is told plainly why. It is never a stored status.
 */
export const NARRATIVE_NOT_ENABLED_STATUS = 'not_enabled';

/**
 * Whether a stored refusal reason is the writer-not-enabled refusal. The reason is
 * the backend's own `reason` code followed by its detail, so the code is the prefix.
 */
export function isNarrativeNotEnabledReason(reason) {
  return typeof reason === 'string' && reason.trim().startsWith(NARRATIVE_NOT_ENABLED_CODE);
}

/**
 * Whether a saved report snapshot was legitimately issued without a narrative
 * because the ADI writer was not enabled for that login. The snapshot carries a
 * `narrative_not_enabled` marker in its payload when the report was exported
 * with the writer disabled, so a later reopen in a fresh session (localStorage
 * cleared) can still recognise the optional state without calling the backend.
 *
 * This is distinct from a missing or unverified narrative, and from a genuine
 * writer failure: those never carry the marker, so they stay fail-closed.
 */
export function isNarrativeOptionalForSnapshot(snapshot) {
  return snapshot?.payload?.narrative_not_enabled === true;
}

export default isNarrativeNotEnabledReason;