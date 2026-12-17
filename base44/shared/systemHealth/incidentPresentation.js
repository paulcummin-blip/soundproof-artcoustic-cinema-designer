/**
 * incidentPresentation.js (shared)
 * --------------------------------
 * HEALTH-21A. Pure presentation rules for System Health incidents.
 *
 * A SystemHealthIncident is a cumulative notification group (mechanism +
 * environment + account). It keeps the first occurrence's project, version and
 * diagnostic summary, and a running occurrence counter. Every individual failure
 * is a separate IncidentOccurrence. These helpers keep the two apart:
 *
 *   - summariseOccurrenceHistory: the group's history, computed from its
 *     occurrence records (never attributed to the current project).
 *   - describeDiagnosticStatus: four separate statements (failure recorded, root
 *     cause, recovery action offered, recovery demonstrated).
 *   - notificationHeading: honest wording for each notification type.
 *
 * Nothing here changes grouping, deduplication, notification frequency or any
 * stored record. No React, no SDK: the reader receives the entity from its caller.
 */

const SCAN_BATCH = 200;
export const HISTORY_SCAN_LIMIT = 2000;
const HISTORY_FIELDS = ['id', 'project_id', 'version_id', 'timestamp'];

// ── Notification wording ────────────────────────────────────────────────────

export const NOTIFICATION_HEADING = Object.freeze({
  send_initial: 'New incident',
  send_reminder: 'Recurring incident — new occurrence detected',
  send_recurrence: 'Recurrence following resolution',
  send_escalation: 'Severity escalation — new occurrence detected',
  send_new_account: 'New account affected',
});

export function notificationHeading(action) {
  return NOTIFICATION_HEADING[action] || 'Alert';
}

export function notificationIntro(action) {
  if (action === 'send_initial') {
    return 'A new incident has been recorded in Sound Proof for administrator review.';
  }
  if (action === 'send_recurrence') {
    return 'A new occurrence has been recorded after this incident was marked resolved. The incident history below is cumulative; the current occurrence describes only this event.';
  }
  return 'A new occurrence has been recorded against an existing incident. The incident history below is cumulative across all projects; the current occurrence describes only this event.';
}

// ── Occurrence history ──────────────────────────────────────────────────────

/**
 * Read the occurrence rows linked to one incident. Bounded: at most
 * HISTORY_SCAN_LIMIT rows. `truncated` is true when more exist than were read.
 */
export async function readIncidentOccurrenceRows(entity, query, { max = HISTORY_SCAN_LIMIT } = {}) {
  const rows = [];
  let cursor = null;
  let truncated = false;
  while (true) {
    const page = await entity.filter(cursor ? { ...query, id: { $lt: cursor } } : query, '-id', SCAN_BATCH, 0, HISTORY_FIELDS);
    const items = Array.isArray(page) ? page : page?.items;
    if (!Array.isArray(items)) throw new Error('Unexpected occurrence response');
    if (!items.length) break;
    for (const item of items) {
      if (cursor && String(item.id) >= String(cursor)) throw new Error('Occurrence pagination did not advance');
      cursor = item.id;
      rows.push(item);
    }
    if (items.length < SCAN_BATCH) break;
    if (rows.length >= max) { truncated = true; break; }
  }
  return { rows, truncated };
}

/**
 * Summarise an incident group's history from its occurrence rows.
 * `counter` is the group's own occurrence_count (the authoritative total).
 * The current project's count is its own; it is never the group total.
 */
export function summariseOccurrenceHistory({ rows = [], counter = 0, truncated = false, currentProjectId = null } = {}) {
  const projects = new Map();
  let attributed = 0;
  let firstMs = Infinity;
  let latestMs = -Infinity;
  let firstAt = null;
  let latestAt = null;
  let latestId = null;
  for (const row of rows) {
    const projectId = typeof row?.project_id === 'string' && row.project_id ? row.project_id : null;
    if (projectId) {
      attributed++;
      projects.set(projectId, (projects.get(projectId) || 0) + 1);
    }
    const ms = Date.parse(row?.timestamp);
    if (Number.isFinite(ms)) {
      if (ms < firstMs) { firstMs = ms; firstAt = row.timestamp; }
      if (ms > latestMs) { latestMs = ms; latestAt = row.timestamp; latestId = row.id ?? null; }
    }
  }
  const complete = !truncated;
  const total = Math.max(Number(counter) || 0, rows.length);
  const currentCount = currentProjectId ? (projects.get(currentProjectId) || 0) : null;
  return {
    complete,
    total,
    linkedOccurrences: rows.length,
    affectedProjects: projects.size,
    otherProjectsAffected: projects.size - (currentProjectId && projects.has(currentProjectId) ? 1 : 0),
    unattributed: complete ? Math.max(total - attributed, 0) : null,
    currentProjectOccurrences: currentCount,
    firstOccurrenceAt: firstAt,
    latestOccurrenceAt: latestAt,
    latestOccurrenceId: latestId,
  };
}

// ── Diagnostic clarity ──────────────────────────────────────────────────────

// Codes whose recorded evidence confirms that a failure happened (and often where)
// but does not establish why. A stored 'confirmed' classification on one of these
// is presented as a confirmed failure with the root cause not established.
const FAILURE_ONLY_CODES = new Set([
  'REPORT_NARRATIVE_FAILED', 'RENDER_FAILED', 'RENDER_VALUE_REJECTED', 'DATA_REQUEST_FAILED',
  'PROJECT_LOAD_FAILED', 'BASS_CALCULATION_FAILED', 'REPORT_SAVED_EVIDENCE_REJECTED',
  'REPORT_EVIDENCE_READ_FAILED', 'DRAFT_REJECTED', 'SECTION_MAPPING_FAILED', 'PROVIDER_FAILED',
  'EVIDENCE_READ_FAILED', 'COMPARISON_EVIDENCE_MISSING', 'COMPARISON_TABLE_EMPTY', 'STORAGE_FAILED',
  'PRINT_PREPARATION_FAILED', 'EXPORT_FAILED', 'ADI_OPTIMISATION_FAILED', 'UNEXPECTED_ERROR',
  'UNHANDLED_ERROR', 'UNHANDLED_REJECTION', 'AUTHENTICATION_CONTEXT_FAILED',
]);

function words(code) {
  return String(code || '').replace(/_/g, ' ').toLowerCase();
}

/**
 * Four separate statements about one incident or occurrence.
 *   failure             what was recorded (error code, HTTP status, stage)
 *   rootCause           confirmed | suspected | not_established
 *   recoveryAction      offered | none | unknown (an action exists; not proof it works)
 *   recoveryDemonstrated demonstrated | attempted_failed | not_demonstrated
 */
export function describeDiagnosticStatus(input = {}) {
  const {
    error_code = null, http_status = null, stage_failed = null,
    cause_classification = null, cause_summary = null,
    workaround_available = null,
    recovery_attempted = false, recovery_successful = false, recovery_summary = null,
  } = input;

  const failureParts = [error_code ? `Error recorded: ${words(error_code)}` : 'No error code recorded'];
  if (http_status) failureParts.push(`HTTP ${http_status}`);
  if (stage_failed) failureParts.push(`stage "${stage_failed}"`);
  const failure = {
    state: error_code ? 'confirmed' : 'not_recorded',
    label: error_code ? 'Confirmed failure' : 'Not recorded',
    text: failureParts.join(', ') + '.',
  };

  let rootCause;
  const stored = cause_classification || 'unknown';
  if (stored === 'confirmed' && !FAILURE_ONLY_CODES.has(error_code)) {
    rootCause = { state: 'confirmed', label: 'Confirmed', text: cause_summary || 'The recorded evidence identifies the cause.' };
  } else if (stored === 'suspected') {
    rootCause = { state: 'suspected', label: 'Suspected', text: cause_summary || 'The recorded evidence is circumstantial; the cause is not confirmed.' };
  } else {
    rootCause = {
      state: 'not_established', label: 'Not established',
      text: 'The failure is recorded, but the underlying root cause has not been established by the recorded evidence. An error code or HTTP status alone does not establish it.',
    };
  }

  const recoveryAction = workaround_available === true
    ? { state: 'offered', label: 'Offered', text: 'A recovery action is available to the user (for example Retry). Its effectiveness is not proven unless recovery is demonstrated below.' }
    : workaround_available === false
      ? { state: 'none', label: 'None', text: 'No recovery action is available to the user.' }
      : { state: 'unknown', label: 'Unknown', text: 'Whether a recovery action is available has not been established.' };

  const recoveryDemonstrated = recovery_attempted && recovery_successful
    ? { state: 'demonstrated', label: 'Demonstrated', text: recovery_summary || 'Successful recovery has been recorded for this incident.' }
    : recovery_attempted
      ? { state: 'attempted_failed', label: 'Attempted, not successful', text: recovery_summary || 'A recovery was attempted and did not succeed.' }
      : { state: 'not_demonstrated', label: 'Not demonstrated', text: 'No successful recovery has been recorded.' };

  return { failure, rootCause, recoveryAction, recoveryDemonstrated };
}