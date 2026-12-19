/**
 * technicalReportGeneration.js
 * ----------------------------
 * REPORT-05A. The presentation model of the Technical Report generation screen.
 *
 * A pure translator. It reads lifecycle signals the generation page ALREADY holds
 * (report readiness, ADI narrative status, illustration readiness, the export
 * pipeline's own progress stage and the authoritative publication status) and
 * returns what the screen should say. It never starts, retries, stores or
 * registers anything, never invents a stage, a percentage or a timer, and adds no
 * request of its own.
 *
 * The four user-facing stages follow the existing export lifecycle:
 *   Preparing report            readiness → narrative → illustration → page composition
 *   Creating PDF                capture, assemble
 *   Saving to Project Library   upload, reconcile, verify_file, record
 *   Technical Report ready      ONLY when publication.status === 'complete', which is set
 *                               after the stored PDF is verified and registered
 *
 * Pure: no React, no DOM, no network.
 */

import { resolveReportExportStage } from '../reportExportStage.js';
import { hasPdfCreationFailure, retryLabelForFailure } from '../reportFailureStage.js';

export const GENERATION_MODE = Object.freeze({
  /** Normal processing. */
  WORKING: 'working',
  /** The upload or record acknowledgement is still being confirmed (recoverable). */
  PENDING: 'pending',
  /** The export stopped and a targeted retry is offered. */
  FAILED: 'failed',
  /** A step before the export needs one designer action (e.g. Retry image). */
  ATTENTION: 'attention',
  /** Stored, verified and registered. */
  READY: 'ready',
});

export const GENERATION_STEPS = Object.freeze([
  'Preparing report',
  'Creating PDF',
  'Saving to Project Library',
  'Technical Report ready',
]);

export const STEP_STATE = Object.freeze({
  DONE: 'done',
  ACTIVE: 'active',
  PENDING: 'pending',
  FAILED: 'failed',
  ATTENTION: 'attention',
});

/**
 * A stage that has stayed active this long gets one calm sentence of reassurance.
 * This is wording only: it never changes a stage, a status or a retry.
 */
export const REASSURANCE_AFTER_SECONDS = 30;

/** What the export pipeline is genuinely doing, by the stage it reports. */
const SECONDARY_BY_STAGE = Object.freeze({
  readiness: 'Preparing report pages.',
  registration: 'Confirming document registration.',
  capture: 'Capturing report pages.',
  assemble: 'Assembling report pages.',
  upload: 'Saving the document to your Project Library.',
  reconcile: 'Verifying saved document.',
  verify_file: 'Verifying saved document.',
  record: 'Registering the document in your Project Library.',
});

/** The documents one publication stores, named as the designer knows them. */
const DOCUMENT_LABEL = Object.freeze({
  project_report: 'Technical Report',
  speaker_design: 'Speaker Design',
});

const PENDING_MESSAGE = 'The document upload or record save is still being confirmed. Retry checks the same operation without creating a duplicate.';

/** "2:05" or "1:02:05". */
export function formatElapsed(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** "Design version 2 · Level 4 plan", from the version the report is for. */
export function buildVersionLabel(number, name) {
  const hasNumber = number !== null && number !== undefined && String(number).trim() !== '';
  const label = hasNumber ? `Design version ${String(number).trim()}` : null;
  const named = typeof name === 'string' && name.trim() ? name.trim() : null;
  return [label, named].filter(Boolean).join(' \u00b7 ') || null;
}

function preExportSecondary({ reportReady, adiRunning, illustrationReady, reportFullyReady, snapshotSaving, integrityPending }) {
  if (!reportReady) return 'Restoring verified engineering results.';
  if (adiRunning) return 'Preparing design commentary.';
  if (!illustrationReady) return 'Preparing cinema illustration.';
  if (!reportFullyReady) return 'Preparing design commentary.';
  if (snapshotSaving) return 'Saving the report record.';
  if (integrityPending) return 'Checking report pages.';
  return 'Preparing report pages.';
}

/**
 * @param {Object} input
 * @param {string} [input.publicationStatus] idle | storing | storage_pending | incomplete | complete
 * @param {{stage?: string}|null} [input.progress] the export pipeline's latest progress snapshot
 * @param {Array} [input.failures] publication.failed
 * @param {boolean} [input.reportReady] engineering evidence and pages are ready
 * @param {boolean} [input.reportFullyReady] ready AND the narrative is accepted
 * @param {boolean} [input.adiRunning] ADI is writing the design commentary
 * @param {boolean} [input.illustrationReady] the cinema illustration has finished
 * @param {boolean} [input.snapshotSaving] the report record is being saved
 * @param {boolean} [input.integrityPending] the composed pages are still being checked
 * @param {{heading: string, message: string, retryLabel?: string}|null} [input.attention]
 *   a pre-export step that needs one designer action
 */
export function resolveGenerationExperience({
  publicationStatus = 'idle',
  progress = null,
  failures = [],
  reportReady = false,
  reportFullyReady = false,
  adiRunning = false,
  illustrationReady = false,
  snapshotSaving = false,
  integrityPending = false,
  attention = null,
} = {}) {
  const list = Array.isArray(failures) ? failures : [];
  const exportStarted = publicationStatus !== 'idle';
  const stage = progress?.stage || null;

  let mode = GENERATION_MODE.WORKING;
  if (publicationStatus === 'complete') mode = GENERATION_MODE.READY;
  else if (publicationStatus === 'storage_pending') mode = GENERATION_MODE.PENDING;
  else if (publicationStatus === 'incomplete') mode = GENERATION_MODE.FAILED;
  else if (attention && !exportStarted) mode = GENERATION_MODE.ATTENTION;

  let activeStep = 0;
  if (mode === GENERATION_MODE.READY) {
    activeStep = GENERATION_STEPS.length - 1;
  } else if (exportStarted) {
    activeStep = resolveReportExportStage({ progress, publicationStatus, failures: list }).activeStep;
  }

  const steps = GENERATION_STEPS.map((label, index) => {
    let state = STEP_STATE.PENDING;
    if (mode === GENERATION_MODE.READY || index < activeStep) state = STEP_STATE.DONE;
    else if (index === activeStep) {
      state = mode === GENERATION_MODE.FAILED ? STEP_STATE.FAILED
        : mode === GENERATION_MODE.ATTENTION ? STEP_STATE.ATTENTION
          : STEP_STATE.ACTIVE;
    }
    return { label, state };
  });

  let secondary = null;
  if (mode === GENERATION_MODE.WORKING) {
    secondary = exportStarted
      ? (SECONDARY_BY_STAGE[stage || 'readiness'] || null)
      : preExportSecondary({ reportReady, adiRunning, illustrationReady, reportFullyReady, snapshotSaving, integrityPending });
  } else if (mode === GENERATION_MODE.PENDING) {
    secondary = 'Confirming the saved document.';
  }

  // The failed document's own stage decides; the last progress stage is only the fallback.
  const stageKnown = list.some((failure) => failure?.stage);
  const captureIncomplete = stageKnown
    ? hasPdfCreationFailure(list)
    : ['readiness', 'capture', 'assemble'].includes(stage || 'readiness');
  // Each failure names the document it belongs to, so the designer recovers that
  // one document and never the whole report.
  const items = list.map((failure) => ({
    key: failure.key,
    document: DOCUMENT_LABEL[failure.key] || DOCUMENT_LABEL.project_report,
    message: failure.error || 'The Technical Report could not be stored.',
    retryLabel: failure.key === 'speaker_design'
      ? 'Retry Speaker Design'
      : (failure.stage ? retryLabelForFailure(failure) : (captureIncomplete ? 'Retry PDF creation' : 'Retry storage')),
  }));
  const companionOnly = list.length > 0 && list.every((failure) => failure?.key === 'speaker_design');

  let notice = null;
  if (mode === GENERATION_MODE.FAILED) {
    notice = {
      heading: captureIncomplete
        ? 'PDF creation could not be completed'
        : companionOnly ? 'The Speaker Design could not be stored' : 'Storage could not be completed',
      message: captureIncomplete
        ? 'The saved report content is available, but PDF creation did not finish. Retry the incomplete PDF.'
        : companionOnly
          ? 'Your Technical Report is saved and available. The Speaker Design could not be stored: retry it on its own.'
          : 'The PDF could not be saved or verified in the Project Library. Retry resumes the incomplete document.',
      items,
      retryLabel: items.length === 0 ? 'Retry storage' : null,
    };
  } else if (mode === GENERATION_MODE.PENDING) {
    notice = {
      heading: 'Saving is still being confirmed',
      message: PENDING_MESSAGE,
      items,
      retryLabel: items.length === 0 ? 'Retry storage' : null,
    };
  } else if (mode === GENERATION_MODE.ATTENTION) {
    notice = {
      heading: attention.heading,
      message: attention.message,
      items: [],
      retryLabel: attention.retryLabel || null,
    };
  }

  return { mode, activeStep, steps, secondary, notice, stageKey: `${mode}:${activeStep}` };
}

export default resolveGenerationExperience;