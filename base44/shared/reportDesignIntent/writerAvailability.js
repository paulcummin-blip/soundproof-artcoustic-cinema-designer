/**
 * writerAvailability.js (shared)
 * ------------------------------
 * Whether a refused Astra Design Intent attempt is the EXPECTED "writer not
 * enabled for this login" state, or a genuine access failure.
 *
 * The writer is optional and scoped by the master admin's flag. A login the flag
 * does not enable is simply not offered the writer: nothing was attempted, no
 * evidence was read and no provider was called, so there is nothing to monitor and
 * no System Health incident to raise.
 *
 * The one case that is NOT expected is when the flag is scoped to listed accounts
 * and the login's own account could not be resolved: the writer cannot then be
 * judged "intentionally unavailable", because whether the login is authorised was
 * never established. That stays a genuine access failure and is still recorded.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** The refusal code for "the writer is not enabled for this login". */
export const WRITER_NOT_ENABLED_REASON = 'writer_flag_off';

/**
 * @param {Object} input
 * @param {Object} [input.attempt] — the refused attempt (`{ ok, reason }`)
 * @param {Object} [input.flag] — resolveGptWriterFlag output the attempt used
 * @param {string|null} [input.writerAccountId] — the login's resolved account
 * @param {boolean} [input.isMasterAdmin]
 * @returns {boolean} true only for an intentional, expected writer-unavailable state
 */
export function writerUnavailabilityIsExpected({
  attempt = null,
  flag = null,
  writerAccountId = null,
  isMasterAdmin = false,
} = {}) {
  if (attempt?.reason !== WRITER_NOT_ENABLED_REASON) return false;
  if (flag?.enabled === true) return false;
  const accountUnresolved = typeof writerAccountId !== 'string' || writerAccountId.trim().length === 0;
  if (flag?.scoped === true && accountUnresolved && isMasterAdmin !== true) return false;
  return true;
}

export default writerUnavailabilityIsExpected;