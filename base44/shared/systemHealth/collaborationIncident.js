// Reports a classified collaboration failure (or recovery) through the existing
// System Health recorder. It adds no monitoring architecture: grouping, notification
// claims, escalation, reminders and recurrence all remain in incidentRecorder.js.
//
// Evidence comes only from the calling server code (verified session, stored project
// ownership, durable receipts). Anything the caller could not verify is recorded as
// Unknown rather than inferred.

import { recordSystemIncident, recordIncidentRecovery } from './incidentRecorder.js';
import { actorEvidence, safeId, SHARED_PERSISTENCE_UNCERTAIN } from './collaborationFailurePolicy.js';

const yesNoUnknown = (value) => (value === true ? 'Yes' : value === false ? 'No' : 'Unknown');

function integritySummary(committed) {
  if (committed === true) return 'Data was committed before the failure.';
  if (committed === false) return 'No data was committed by the failed operation.';
  return 'Unknown. The stored outcome has not been established.';
}

/** The bounded text an administrator reads. Never carries payloads or credentials. */
export function buildCollaborationSummary(classification, actor, { stage = null, extra = null } = {}) {
  return [
    classification.cause_summary,
    stage ? `Terminal stage: ${stage}.` : null,
    actor.summary,
    `Data committed: ${yesNoUnknown(classification.data_committed)}. User blocked: ${yesNoUnknown(classification.user_blocked)}.`,
    classification.workaround_text ? `Workaround: ${classification.workaround_text}` : 'Workaround: Unknown.',
    extra,
  ].filter(Boolean).join(' ').slice(0, 900);
}

/**
 * Record one genuine failure. Callers decide beforehand with the policy module; this
 * only refuses to record when the policy said it is not a genuine failure.
 * Fail-open: returns { recorded: false } and never throws.
 */
export async function recordCollaborationIncident(client, {
  classification, component, operation, actor = actorEvidence(), projectId = null, versionId = null,
  stage = null, operationId = null, httpStatus = null, environment = null, groupingScope = null,
  detail = null, extra = null,
  // HEALTH-21B.1: execution provenance, supplied only by server code from stored or verified evidence.
  frontendBuildId = null, sourceRevision = null, actingUser = null,
  // REPORT-04B: the sanitised export timing summary, attached to the occurrence unchanged.
  exportDiagnostics = null,
}) {
  try {
    if (!classification || classification.genuine !== true) return { recorded: false, reason: 'not_a_failure' };
    return await recordSystemIncident(client, {
      component, operation,
      error_code: classification.error_code,
      severity: classification.severity,
      account_id: actor.affectedAccountId,
      project_id: safeId(projectId), version_id: safeId(versionId),
      http_status: httpStatus, runtime_environment: environment || undefined,
      operation_id: operationId, stage_failed: stage,
      diagnostic_summary: buildCollaborationSummary(classification, actor, { stage, extra }),
      error_detail: detail ? String(detail).slice(0, 300) : null,
      user_blocked: classification.user_blocked,
      workaround_available: classification.workaround_available,
      cause_classification: classification.cause_classification,
      cause_summary: classification.cause_summary,
      data_committed: classification.data_committed,
      data_integrity_summary: integritySummary(classification.data_committed),
      grouping_scope: groupingScope || `${component}:${operation}:${stage || ''}`,
      frontend_build_id: frontendBuildId, source_revision: sourceRevision, acting_user: actingUser,
      export_diagnostics: exportDiagnostics,
      recovery_reset: true,
    });
  } catch {
    return { recorded: false, fail_open: true };
  }
}

/**
 * A pending authoritative write was settled or recovered. Updates the open incident
 * for the same account only; a recovery with no open incident records nothing.
 */
export async function recordCollaborationRecovery(client, { component, operation, actor = actorEvidence(), summary, errorCode = SHARED_PERSISTENCE_UNCERTAIN }) {
  return recordIncidentRecovery(client, {
    component, operation, error_code: errorCode, account_id: actor.affectedAccountId,
    summary: `${summary} Acting account: ${actor.actingAccountId || 'Unknown'}.`,
  });
}