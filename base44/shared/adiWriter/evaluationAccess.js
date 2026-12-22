/**
 * evaluationAccess.js (shared)
 * ----------------------------
 * ADI-WRITER-02A. WHO MAY RUN THE INTERNAL WRITER COMPARISON.
 *
 * The comparison is internal engineering work, not a dealer feature: it spends
 * chargeable provider requests, it holds an answer key, and it exists to choose the
 * writing architecture behind every customer-facing document. It is therefore
 * restricted to the platform's own master administrator, and the decision is made
 * from the SERVER-RESOLVED access context rather than from anything the browser says.
 *
 * Both ends read this one rule: the function refuses the request, and the page does
 * not offer it. Neither is trusted to be the only guard.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** The refusal the page shows when the rule does not pass. */
export const EVALUATION_ACCESS_MESSAGE = 'Master administrator access is required to run the writer comparison.';

/**
 * Whether this access context may use the comparison.
 *
 * @param {Object|null} accessContext — the server-resolved account access context
 * @returns {{ allowed: boolean, status: number, message: string|null }}
 */
export function evaluationAccess(accessContext) {
  if (accessContext?.isMasterAdmin === true) {
    return { allowed: true, status: 200, message: null };
  }
  return { allowed: false, status: 403, message: EVALUATION_ACCESS_MESSAGE };
}

export default evaluationAccess;