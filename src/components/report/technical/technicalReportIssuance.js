/**
 * technicalReportIssuance
 * -----------------------
 * REPORT-03D.4. The one place that decides how a Technical Report is reached
 * from any surface that is not the Documents & Assets panel itself (Design
 * Review, the standalone Technical Report page, a stored autoPrint link).
 *
 * There is ONE issuance pathway: the Technical Report workflow that captures
 * the canonical pages, prepares the mandatory illustration, stores and verifies
 * the PDF and registers it in the Project Library (REPORT-03B.2). This module
 * never creates, prints, stores or registers a document. It only
 *   - chooses between retrieving the existing current registered PDF and
 *     entering that workflow, from the version's own workflow status, and
 *   - builds the URLs that lead into it.
 *
 * Pure: no React, no network, no browser APIs.
 */

import {
  REPORT_ROUTE,
  buildReportPairingUrl,
  readLibraryContext,
} from '@/components/report/reportLibraryContext';
import { readProposalContext } from '@/components/report/proposalReportContext';
import { readRequestedVersionId } from '@/components/report/reportVersionRequest';
import {
  REPORT_AUTOPRINT_PARAM,
  REPORT_UPDATE_PARAM,
  REPORT_AUTOSTORE_PARAM,
  REPORT_REGENERATE_INTENT_PARAM,
} from '@/components/report/reportActionIntent';
import { WORKFLOW_STATE } from '@/components/documentWorkflow/documentWorkflowStatus';

/** What the Technical Report action does. */
export const TECHNICAL_REPORT_ACTION = Object.freeze({
  /** A current, registered PDF exists: retrieve it. Nothing is regenerated. */
  RETRIEVE: 'retrieve',
  /** No current report: enter the normal Technical Report creation workflow. */
  CREATE: 'create',
  /** A creation is already running. */
  BUSY: 'busy',
  /** Neither is safe right now. */
  UNAVAILABLE: 'unavailable',
});

export const RETRIEVE_LABEL = 'Download Technical Report (PDF)';

const CREATE_LABEL = Object.freeze({
  [WORKFLOW_STATE.OUTDATED]: 'Update Technical Report',
  [WORKFLOW_STATE.FAILED]: 'Retry Technical Report',
});

/**
 * Decide the Technical Report action for one design version.
 *
 * Only a READY report (current for the design, with its stored file) is ever
 * retrieved. An outdated, previous, failed or unverified document is never
 * offered as the current report.
 *
 * @param {Object} input
 * @param {string|null} input.state - the Technical Report's WORKFLOW_STATE
 * @param {boolean} input.hasStoredFile - the registered record has its stored PDF
 * @param {boolean} input.canCreate - the existing creation readiness decision
 * @param {boolean} [input.canWrite] - false for a read-only shared project
 * @param {boolean} [input.loading] - the workflow status is still being read
 * @returns {{kind: string, label: string, disabled: boolean, reason: string|null}}
 */
export function resolveTechnicalReportAction({
  state = null,
  hasStoredFile = false,
  canCreate = false,
  canWrite = true,
  loading = false,
} = {}) {
  if (loading) {
    return { kind: TECHNICAL_REPORT_ACTION.UNAVAILABLE, label: RETRIEVE_LABEL, disabled: true, reason: 'Checking the saved report…' };
  }
  if (state === WORKFLOW_STATE.READY && hasStoredFile) {
    return { kind: TECHNICAL_REPORT_ACTION.RETRIEVE, label: RETRIEVE_LABEL, disabled: false, reason: null };
  }
  if (state === WORKFLOW_STATE.GENERATING) {
    return { kind: TECHNICAL_REPORT_ACTION.BUSY, label: 'Creating Technical Report…', disabled: true, reason: null };
  }
  if (state === WORKFLOW_STATE.VERIFICATION_UNAVAILABLE || state === WORKFLOW_STATE.READY) {
    return {
      kind: TECHNICAL_REPORT_ACTION.UNAVAILABLE,
      label: RETRIEVE_LABEL,
      disabled: true,
      reason: 'The saved report could not be verified. Update results in Documents & Assets.',
    };
  }
  const label = CREATE_LABEL[state] || 'Create Technical Report';
  if (!canWrite) {
    return { kind: TECHNICAL_REPORT_ACTION.CREATE, label, disabled: true, reason: 'This shared project is read-only.' };
  }
  if (!canCreate) {
    return { kind: TECHNICAL_REPORT_ACTION.CREATE, label, disabled: true, reason: 'The design is not complete enough to create the Technical Report yet.' };
  }
  return { kind: TECHNICAL_REPORT_ACTION.CREATE, label, disabled: false, reason: null };
}

/**
 * The URL of the report renderer, carrying the creation / update intents. This
 * is the builder the Documents & Assets panel and Design Review both use, so
 * neither composes its own route.
 */
export function buildReportRendererUrl({
  projectId,
  versionId = null,
  shared = false,
  updateReport = false,
  autoPrint = false,
  autoStore = false,
  regenerateIntent = false,
  contextRevision = null,
  skipQuestionIds = null,
} = {}) {
  const params = new URLSearchParams();
  params.set('projectId', projectId);
  if (versionId) params.set('versionId', versionId);
  if (shared) params.set('shared', '1');
  if (updateReport) params.set(REPORT_UPDATE_PARAM, '1');
  if (autoPrint) params.set(REPORT_AUTOPRINT_PARAM, '1');
  if (autoStore) params.set(REPORT_AUTOSTORE_PARAM, '1');
  if (regenerateIntent) params.set(REPORT_REGENERATE_INTENT_PARAM, '1');
  if (contextRevision) params.set('ctxRev', contextRevision);
  // Temporary skip exclusions from the Design Context review travel with the
  // request so the report page does not re-ask skipped questions.
  if (Array.isArray(skipQuestionIds) && skipQuestionIds.length > 0) {
    params.set('skipCtx', skipQuestionIds.join(','));
  }
  return `${REPORT_ROUTE.VISUAL}?${params.toString()}`;
}

/**
 * Where a legacy Technical Report link leads. The destination is always the
 * authoritative report route, for the same project and version, with the
 * Library and proposal context preserved. A legacy autoPrint=1 link becomes
 * "retrieve the current registered PDF": it can never carry a generation
 * intent, so it can never create, print or register a document.
 *
 * @param {string|URLSearchParams} search - the legacy URL's search string
 * @param {{download?: boolean}} [options] - retrieve the current PDF on open
 */
export function authoritativeTechnicalReportUrl(search, { download = false } = {}) {
  const params = typeof search?.get === 'function' ? search : new URLSearchParams(search || '');
  const extraParams = {};
  if (params.get('shared') === '1') extraParams.shared = '1';
  if (download) extraParams[REPORT_AUTOPRINT_PARAM] = '1';
  return buildReportPairingUrl({
    route: REPORT_ROUTE.VISUAL,
    projectId: params.get('projectId') || params.get('id') || null,
    versionId: readRequestedVersionId(params),
    libraryContext: readLibraryContext(params),
    proposalContext: readProposalContext(params.toString()),
    extraParams: Object.keys(extraParams).length > 0 ? extraParams : null,
  });
}