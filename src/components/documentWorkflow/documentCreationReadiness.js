/**
 * documentCreationReadiness
 * -------------------------
 * ONE decision: may the Technical Report / Speaker Design be created now?
 *
 * It owns no engineering rule. It composes:
 *   - the minimum-system check (installed products, 5.1 or greater), and
 *   - the existing canonical report readiness verdict (room, speakers,
 *     complete and current engineering publication, bass, pricing) — the same
 *     authority the Project Report page validates with, so an enabled button can
 *     never lead to a "Project Report Not Ready" screen.
 *
 * A complete assessment with lower RP22 performance is READY: the verdict never
 * looks at performance levels, only at completeness and currency.
 */

import { REPORT_STATE } from '@/components/report/reportReadinessAuthority';

export const CREATION_STATUS = Object.freeze({
  INCOMPLETE: 'incomplete',   // the system itself is not complete yet
  CALCULATING: 'calculating', // assessment still calculating, saving or loading
  BLOCKED: 'blocked',         // system complete, evidence not valid/current yet
  READY: 'ready',
});

export const CREATION_MESSAGE = Object.freeze({
  [CREATION_STATUS.INCOMPLETE]: 'Complete your system design to enable document creation.',
  [CREATION_STATUS.CALCULATING]: 'Your design assessment is being calculated and saved.',
  [CREATION_STATUS.BLOCKED]: 'Document creation is available once the design assessment is complete and up to date.',
  [CREATION_STATUS.READY]: null,
});

const PRICING_MESSAGE = 'Complete product pricing to enable document creation.';

/**
 * @param {object} input
 * @param {boolean} input.systemComplete   resolveMinimumSystem().complete
 * @param {object}  input.readiness        useProjectReportReadiness() result
 */
export function resolveDocumentCreation({ systemComplete = false, readiness = null } = {}) {
  if (!systemComplete) {
    return { status: CREATION_STATUS.INCOMPLETE, canCreate: false, message: CREATION_MESSAGE.incomplete };
  }
  if (!readiness || readiness.loading || readiness.state === REPORT_STATE.PREPARING) {
    return { status: CREATION_STATUS.CALCULATING, canCreate: false, message: CREATION_MESSAGE.calculating };
  }
  if (readiness.state === REPORT_STATE.READY) {
    return { status: CREATION_STATUS.READY, canCreate: true, message: null };
  }
  const pricingOnly = Array.isArray(readiness.missing)
    && readiness.missing.length > 0
    && readiness.missing.every((item) => item?.key === 'pricing');
  return {
    status: CREATION_STATUS.BLOCKED,
    canCreate: false,
    message: pricingOnly ? PRICING_MESSAGE : CREATION_MESSAGE.blocked,
  };
}

export default resolveDocumentCreation;