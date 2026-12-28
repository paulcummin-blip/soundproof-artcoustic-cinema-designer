import {recordSystemIncident} from "./incidentRecorder.js";
import {reportDocumentOperationFailure} from "./documentFailureIncident.js";
import {backendReleaseIdentity, safeReleaseIdentity, safeSourceRevision} from "./releaseIdentity.js";
import {actingUserIdentity, ACTING_USER_SOURCE} from "./actingUserIdentity.js";
import {sanitizeExportDiagnostics, isStaleDiagnostics, effectiveDiagnostics, writeExportDiagnostics} from "./exportDiagnostics.js";
/**
 * operationMonitor.js (shared)
 * ----------------------------
 * Durable operation lifecycle tracking for Sound Proof System Health.
 *
 * Called by trusted backend functions (generateProposal, manageMonitoredOperation,
 * runSystemHealthWatchdog) to record the start, progress, completion and failure
 * of critical operations. Each operation gets a durable MonitoredOperation record
 * that the watchdog inspects to detect stalls.
 *
 * FAIL-OPEN: every function catches its own errors and never throws. Monitoring
 * failures must not block the dealer's operation. A failed monitoring write
 * returns { recorded: false, error } and the caller continues.
 *
 * SAFETY: the record never stores proposal text, client briefs, passwords,
 * tokens, secrets or confidential content — only safe diagnostic codes, stage
 * names and operation identifiers.
 *
 * Backend-only: receives the service-role SDK client from the calling function.
 */

export const OPERATION_TYPE = Object.freeze({
  PROPOSAL_GENERATION: 'proposal_generation',
  REPORT_EXPORT: 'report_export',
  CLIENT_REQUEST: 'client_request',
});

/**
 * Conservative initial stall thresholds (milliseconds), informed by measured
 * durations. A long but progressing 42-page report must not be marked failed.
 *
 * - suspected_ms: time since last_progress_at before marking 'suspected_stalled'.
 * - confirmed_ms: time since last_progress_at before confirming failure.
 *
 * Proposal generation: 10 min suspected, 20 min confirmed.
 * Report export: 15 min suspected, 30 min confirmed (PDF capture can be slow).
 */
export const STALL_THRESHOLDS = Object.freeze({
  client_request: { suspected_ms: 120000, confirmed_ms: 180000 },
  proposal_generation: { suspected_ms: 10 * 60 * 1000, confirmed_ms: 20 * 60 * 1000 },
  report_export: { suspected_ms: 15 * 60 * 1000, confirmed_ms: 30 * 60 * 1000 },
});

/**
 * Determine the severity of a confirmed stall for a given operation type.
 * Proposal generation stall = high (dealer is waiting, needs email alert).
 * Report export stall = high (dealer cannot finish; alert the administrator).
 */
export function stallSeverity(operationType, initialStage = null) {
  // An optional convenience lookup that stalls does not stop the dealer
  // working; every other client request keeps its high severity.
  if (operationType === OPERATION_TYPE.CLIENT_REQUEST && isOptionalClientOperation(initialStage)) return 'low';
  switch (operationType) {
    case OPERATION_TYPE.PROPOSAL_GENERATION:
      return 'high';
    case OPERATION_TYPE.REPORT_EXPORT:
    case OPERATION_TYPE.CLIENT_REQUEST:
      return 'high';
    default:
      return 'medium';
  }
}

/**
 * Optional client requests: background lookups whose failure only hides an
 * optional convenience (e.g. the Dealer Page link). The browser names the
 * operation as `function:<name>`; the server decides severity from this
 * allow-list, never from anything the browser claims about impact.
 */
export const OPTIONAL_CLIENT_OPERATIONS = Object.freeze([
  'function:resolveDealerAccountNavigation',
]);

export function isOptionalClientOperation(operation) {
  return typeof operation === 'string' && OPTIONAL_CLIENT_OPERATIONS.includes(operation);
}

/** The operation name the browser started the record with (first timeline stage). */
export function operationInitialStage(record) {
  const first = Array.isArray(record?.stage_timeline) ? record.stage_timeline[0]?.stage : null;
  return first || record?.current_stage || null;
}

/** Severity of a browser-reported request failure (DATA_REQUEST_FAILED / DATA_REQUEST_STALLED). */
export function clientFailureSeverity(operation, code, context = {}) {
  if (context.route === '/Projects' && !context.projectId && !context.versionId &&
      !context.httpStatus && !context.testRunId && context.userBlocked !== true) {
    const poll = operation === 'poll:getProfessionalProjectCapacity' || operation === 'poll:getEffectivePromotion';
    if (poll && (code === 'DATA_REQUEST_FAILED' || code === 'DATA_REQUEST_STALLED')) return 'low';
    if (operation === 'activity:recordAccountAccess' && code === 'DATA_REQUEST_FAILED') return 'low';
  }
  // A rejection nothing handled says neither what was interrupted nor that anyone was
  // affected. Unknown impact is medium: recorded, and alerted only if it recurs.
  if (code === 'UNHANDLED_REJECTION' && context.userBlocked !== true &&
      (operation === 'async-action' || operation === 'background:shared-project-list')) return 'medium';
  const isRequestFailure = code === 'DATA_REQUEST_FAILED' || code === 'DATA_REQUEST_STALLED';
  return isRequestFailure && isOptionalClientOperation(operation) ? 'low' : 'high';
}

function extractRecord(filterResult) {
  return (Array.isArray(filterResult) ? filterResult : (filterResult?.items || []))[0] || null;
}

/**
 * Start monitoring an operation. Creates a MonitoredOperation record.
 */
export async function startOperation(serviceClient, {
  operation_id,
  operation_type,
  account_id = null,
  project_id = null,
  version_id = null,
  proposal_id = null,
  initial_stage = 'started',
  runtime_environment = null,
  initiated_by = null,
  test_run_id = null,
  // HEALTH-21B.1: the build artifact that started the operation, captured once here and
  // never rewritten, so a retry from another build cannot replace the originating identity.
  // Anything that is not a recognised identity is stored as unknown (null).
  frontend_build_id = null,
  source_revision = null,
}) {
  try {
    const now = new Date().toISOString();
    await serviceClient.asServiceRole.entities.MonitoredOperation.create({
      operation_id,
      operation_type,
      initiated_by,
      ...(['preview','production'].includes(runtime_environment) ? {runtime_environment} : {}),
      frontend_build_id: safeReleaseIdentity(frontend_build_id),
      source_revision: safeSourceRevision(source_revision),
      backend_release_id: backendReleaseIdentity(),
      account_id,
      project_id,
      version_id,
      proposal_id,
      started_at: now,
      last_progress_at: now,
      current_stage: initial_stage,
      stage_timeline: [{ stage: initial_stage, timestamp: now }],
      state: 'running',
      error_code: null,
      diagnostic_summary: null,
      data_committed: null,
      data_integrity_summary: null,
      incident_reference: null,
      completed_at: null,
      cancelled_at: null,
      watchdog_notified: false,
      test_run_id: test_run_id || null,
    });
    return { recorded: true, operation_id };
  } catch (err) {
    console.error(`[operationMonitor] startOperation failed: ${err?.message || err}`);
    return { recorded: false, error: err?.message };
  }
}

/**
 * Report meaningful progress. Updates current_stage and last_progress_at,
 * and clears a suspected_stalled state back to running.
 */
export async function reportOperationProgress(serviceClient, { operation_id, stage, diagnostics = null }) {
  try {
    const existing = await serviceClient.asServiceRole.entities.MonitoredOperation.filter(
      { operation_id },
      { limit: 1 },
    );
    const record = extractRecord(existing);
    if (!record) return { recorded: false, error: 'Operation not found' };

    // REPORT-04B: a delayed progress report that carries a snapshot the record already
    // holds (or has moved past) is stale. It changes nothing, so it can never overwrite
    // a newer stage, a newer snapshot or terminal evidence.
    const summary = sanitizeExportDiagnostics(diagnostics);
    if (summary && isStaleDiagnostics(record, summary)) return { recorded: false, stale: true, operation_id };

    const now = new Date().toISOString();
    const timeline = Array.isArray(record.stage_timeline) ? record.stage_timeline : [];
    timeline.push({ stage, timestamp: now });
    await serviceClient.asServiceRole.entities.MonitoredOperation.update(record.id, {
      current_stage: stage,
      last_progress_at: now,
      stage_timeline: timeline,
      ...(record.state === 'suspected_stalled' ? { state: 'running' } : {}),
    });
    // Separate, conditional and fail-open: never decides the progress report.
    if (summary) await writeExportDiagnostics(serviceClient.asServiceRole.entities, record, summary);
    return { recorded: true, operation_id, stage };
  } catch (err) {
    console.error(`[operationMonitor] reportOperationProgress failed: ${err?.message || err}`);
    return { recorded: false, error: err?.message };
  }
}

/**
 * Mark an operation as completed. Only call after the stored artifact has
 * passed verification.
 */
export async function completeOperation(serviceClient, { operation_id, proposal_id = null, data_committed = null, data_integrity_summary = null, diagnostics = null }) {
  try {
    const existing = await serviceClient.asServiceRole.entities.MonitoredOperation.filter(
      { operation_id },
      { limit: 1 },
    );
    const record = extractRecord(existing);
    if (!record) return { recorded: false, error: 'Operation not found' };

    const now = new Date().toISOString();
    await serviceClient.asServiceRole.entities.MonitoredOperation.update(record.id, {
      state: 'completed',
      current_stage: 'completed',
      last_progress_at: now,
      completed_at: now,
      ...(proposal_id ? { proposal_id } : {}),
      ...(data_committed !== null ? { data_committed } : {}),
      ...(data_integrity_summary !== null ? { data_integrity_summary } : {}),
    });
    // REPORT-04B: a completed export keeps its timing summary for comparison.
    const summary = sanitizeExportDiagnostics(diagnostics);
    if (summary) await writeExportDiagnostics(serviceClient.asServiceRole.entities, record, summary);
    return { recorded: true, operation_id };
  } catch (err) {
    console.error(`[operationMonitor] completeOperation failed: ${err?.message || err}`);
    return { recorded: false, error: err?.message };
  }
}

/**
 * Mark an operation as failed. Links the incident reference when available.
 */
export async function failOperation(serviceClient, {
  operation_id,
  error_code,
  diagnostic_summary = null,
  incident_reference = null,
  data_committed = null,
  data_integrity_summary = null,
  // Verified caller evidence for document issuance failures: { kind, stage, permissionRefused,
  // actingAccountId, actingUserId }. Optional; the failing stage is otherwise read from the receipts.
  document = null,
  // REPORT-04B: the browser's compact export timing summary, sanitised here.
  diagnostics = null,
}) {
  try {
    const existing = await serviceClient.asServiceRole.entities.MonitoredOperation.filter(
      { operation_id },
      { limit: 1 },
    );
    const record = extractRecord(existing);
    if (!record) return { recorded: false, error: 'Operation not found' };

    // The evidence that stands for this failure: the newest snapshot, whether it is the one
    // just received or one already stored. The same value is attached to the occurrence.
    const summary = sanitizeExportDiagnostics(diagnostics);
    const exportDiagnostics = effectiveDiagnostics(record, summary);

    let documentHandled = false;
    if (!incident_reference && record.operation_type === OPERATION_TYPE.REPORT_EXPORT) {
      const outcome = await reportDocumentOperationFailure(serviceClient, record, { errorCode: error_code, summary: diagnostic_summary, document: document || {}, exportDiagnostics });
      if (outcome.issued) {
        // File and Library record are both stored: the document is issued and retrievable.
        // A late or repeated failure signal must neither alert nor overwrite that outcome.
        await serviceClient.asServiceRole.entities.MonitoredOperation.update(record.id, {
          state: 'completed', current_stage: 'completed', completed_at: new Date().toISOString(), data_committed: true,
        });
        return { recorded: true, operation_id, suppressed: 'already_issued' };
      }
      incident_reference = outcome.reference;
      documentHandled = true;
      if (data_committed === null) data_committed = outcome.classification.data_committed;
    }

    if (!incident_reference && !documentHandled) {
      const incident = await recordSystemIncident(serviceClient, {
        component:'operation_monitoring',operation:record.operation_type,error_code:error_code || 'UNEXPECTED_ERROR',
        severity:stallSeverity(record.operation_type, operationInitialStage(record)) === 'low' ? 'low' : 'high',
        account_id:record.account_id,project_id:record.project_id,version_id:record.version_id,
        diagnostic_summary:diagnostic_summary || 'The monitored operation failed.',
        frontend_build_id:record.frontend_build_id || null,source_revision:record.source_revision || null,
        acting_user:actingUserIdentity({userId:record.initiated_by,source:ACTING_USER_SOURCE.OPERATION_INITIATOR}),
        operation_id,stage_failed:record.current_stage,stage_timeline:record.stage_timeline,
        data_committed,data_integrity_summary,
        export_diagnostics: record.operation_type === OPERATION_TYPE.REPORT_EXPORT ? exportDiagnostics : null,
      });
      incident_reference=incident?.reference || null;
    }
    await serviceClient.asServiceRole.entities.MonitoredOperation.update(record.id, {
      state: 'failed',
      error_code: error_code || 'UNKNOWN',
      diagnostic_summary,
      incident_reference,
      last_progress_at: new Date().toISOString(),
      ...(data_committed !== null ? { data_committed } : {}),
      ...(data_integrity_summary !== null ? { data_integrity_summary } : {}),
    });
    // Kept on the operation even when the incident was joined or already existed.
    if (summary) await writeExportDiagnostics(serviceClient.asServiceRole.entities, record, summary);
    return { recorded: true, operation_id };
  } catch (err) {
    console.error(`[operationMonitor] failOperation failed: ${err?.message || err}`);
    return { recorded: false, error: err?.message };
  }
}

/**
 * Mark an operation as cancelled (abandoned by the dealer).
 */
export async function cancelOperation(serviceClient, { operation_id }) {
  try {
    const existing = await serviceClient.asServiceRole.entities.MonitoredOperation.filter(
      { operation_id },
      { limit: 1 },
    );
    const record = extractRecord(existing);
    if (!record) return { recorded: false, error: 'Operation not found' };

    const now = new Date().toISOString();
    await serviceClient.asServiceRole.entities.MonitoredOperation.update(record.id, {
      state: 'cancelled',
      cancelled_at: now,
      last_progress_at: now,
    });
    return { recorded: true, operation_id };
  } catch (err) {
    console.error(`[operationMonitor] cancelOperation failed: ${err?.message || err}`);
    return { recorded: false, error: err?.message };
  }
}

export default {
  startOperation,
  reportOperationProgress,
  completeOperation,
  failOperation,
  cancelOperation,
  OPERATION_TYPE,
  STALL_THRESHOLDS,
  stallSeverity,
};