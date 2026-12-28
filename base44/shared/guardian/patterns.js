/**
 * GUARDIAN-02 — what the incident history establishes about one occurrence.
 *
 * Pure functions over existing incident attributes: no SDK, no AI, no writes.
 * Three separate questions are answered and never merged: was a dealer affected,
 * did the work recover, and is the same failure repeating. Where the records do
 * not answer one, the answer says so.
 */

// Failure identity and the recurrence threshold are shared with System Health alerting.
import { FREQUENT, failureSignature } from '../systemHealth/recurrence.js';
export { failureSignature };

/** `matches` is every occurrence in the window with the same signature, including this one. */
export function recurrenceOf(signature, matches) {
  if (!signature) return { recurrence: 'not_comparable', occurrences: 1, dealers: 0, projects: 0, first_at: null };
  const distinct = (field) => new Set(matches.map((row) => row[field]).filter(Boolean)).size;
  const dealers = distinct('account_id');
  const projects = distinct('project_id');
  const oneProject = projects === 1 && matches.every((row) => row.project_id);
  let recurrence = 'repeated_unattributed';
  if (matches.length <= 1) recurrence = 'isolated';
  else if (dealers > 1) recurrence = 'multiple_dealers';
  else if (oneProject) recurrence = 'one_project';
  else if (dealers === 1) recurrence = 'one_dealer';
  const first = matches.map((row) => row.timestamp).filter(Boolean).sort()[0] || null;
  return { recurrence, occurrences: Math.max(1, matches.length), dealers, projects, first_at: first };
}

export function impactOf(occ, rule) {
  if (occ.runtime_environment !== 'production') return 'preview_only';
  if (rule === 'activity_unverified') return 'unconfirmed';
  if (occ.user_blocked === true) return 'interrupted';
  if (rule === 'background_read' || String(occ.failure_mechanism || '').startsWith('BACKGROUND_') || occ.severity === 'low') return 'background';
  return 'unconfirmed';
}

/** Which later completed operations would show that this kind of work recovered.
 *  Issuing a report needs published engineering, so it also evidences the
 *  engineering and project-opening paths. A failure with no entry has none. */
export function recoveryEvidenceTypes(occ) {
  const text = `${occ.component} ${occ.operation} ${occ.error_code}`;
  if (occ.operation === 'data:ReportSnapshot.update' && occ.page_path === '/RP22ClientReport') return ['report_export'];
  if (/DESIGN_SAVE|design_save/.test(text)) return ['design_save'];
  if (/generateProposal|proposal_generation/.test(text)) return ['proposal_generation'];
  if (/engineering/i.test(text)) return ['engineering_cache_write', 'report_export'];
  if (/PROJECT_LOAD_/.test(text)) return ['design_save', 'report_export'];
  if (/^DOCUMENT_|REPORT_|report_export|LIBRARY_REGISTRATION/.test(occ.error_code || '') || /report_export|report_generation/.test(text)) return ['report_export'];
  return [];
}

/**
 * recovered       — System Health recorded a recovery for this latest occurrence, or
 *                   a later operation of the same kind completed on the same design.
 * still_failing   — the same failure happened again on this project and nothing completed since.
 * not_established — the records do not say.
 */
export function recoveryOf(occ, { incident = null, operations = [], matches = [] } = {}) {
  const snapshot = occ.operation === 'data:ReportSnapshot.update';
  const document = snapshot || occ.error_code === 'DRAFT_REJECTED';
  if (!document && incident?.recovery_successful === true && incident.last_detected_at <= occ.timestamp) return 'recovered';
  const types = recoveryEvidenceTypes(occ);
  const sameWork = (row) => row.project_id && row.project_id === occ.project_id &&
    (!row.account_id || !occ.account_id || row.account_id === occ.account_id) &&
    (!row.runtime_environment || !occ.runtime_environment || row.runtime_environment === occ.runtime_environment) &&
    (!row.version_id || !occ.version_id || row.version_id === occ.version_id) &&
    (!document || (occ.account_id && occ.version_id && row.account_id === occ.account_id &&
      row.version_id === occ.version_id && occ.runtime_environment && row.runtime_environment === occ.runtime_environment));
  const latest = matches.filter(sameWork).map((row) => row.timestamp).sort().at(-1) || occ.timestamp;
  if (operations.some((op) => types.includes(op.operation_type) && op.state === 'completed' && sameWork(op) && op.started_at > latest)) return 'recovered';
  return latest > occ.timestamp ? 'still_failing' : 'not_established';
}

/** What an administrator should do. `action` and `review` are the significant ones. */
export function attentionOf({ impact, recovery, recurrence, occurrences }) {
  const repeating = recurrence === 'multiple_dealers' || occurrences >= FREQUENT;
  if (impact === 'background' || impact === 'preview_only') return 'none';
  if (recovery === 'recovered') return repeating ? 'review' : 'none';
  if (impact === 'interrupted' || recurrence === 'multiple_dealers') return 'action';
  return repeating || recovery === 'still_failing' ? 'review' : 'watch';
}