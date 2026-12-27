/**
 * GUARDIAN-02 — the administrator's briefing.
 *
 * Built from stored automatic assessments of the last seven days. Repeats of one
 * failure become one line. Dealer and project names are read from the original
 * occurrence at display time and are never copied into Guardian's history.
 * Recovery is checked again here, because work often recovers after an
 * assessment was made. Reads only.
 */

import { assessOccurrence } from './diagnosticRules.js';
import { attentionOf, failureSignature, recoveryEvidenceTypes, recoveryOf } from './patterns.js';

const WINDOW_MS = 7 * 86400000;
const MAX_ASSESSMENTS = 500;
const MAX_ITEMS = 8;
const ORDER = { action: 0, review: 1 };
/** Rules whose finding states what is known of the cause, not only the symptom. */
const CAUSE_RULES = new Set(['writer_disabled', 'verification_wording', 'product_role', 'seat_scope', 'p14_surplus', 'claim_support', 'stale_report', 'missing_parameter', 'page_fit', 'upload']);

const IMPACT = {
  interrupted: 'Recorded as interrupting the dealer\'s work.',
  unconfirmed: 'Not confirmed.',
};
const RECOVERY = {
  recovered: 'Recovered. Later related work completed.',
  still_failing: 'The same failure happened again and no later success is recorded.',
  not_established: 'No later success is recorded.',
};

/** What a failed request was for. Anything unlisted keeps System Health's own sentence. */
const REQUESTS = {
  sharedEngineeringPersistence: 'saved engineering results',
  publishEngineering: 'publishing engineering results',
  getEffectivePromotion: 'current promotions',
  getProfessionalProjectCapacity: 'the project allowance',
  getAuthorizedProductMaster: 'the product list',
  projectSharePilot: 'project sharing',
  readIssuedProjectDocuments: 'issued documents',
};

function headline(occ, finding) {
  if (occ.operation === 'data:ReportSnapshot.update' && !occ.http_status)
    return 'A report save could not be confirmed at the time.';
  if (occ.error_code === 'DRAFT_REJECTED') return /\binvented_benefit\b/.test(occ.diagnostic_summary||'')
    ? 'Proposal validation rejected an unsupported benefit.' : 'The proposal draft did not pass validation.';
  const request = REQUESTS[String(occ.operation || '').replace(/^function:/, '')];
  if (request && occ.error_code === 'DATA_REQUEST_FAILED') return `A request for ${request} failed.`;
  if (request && occ.error_code === 'DATA_REQUEST_STALLED') return `A request for ${request} did not finish.`;
  return String(occ.diagnostic_summary || finding || '').split(/(?<=\.)\s/)[0].slice(0, 200);
}

function recurrenceText({ recurrence, occurrences, dealers }) {
  const times = `${occurrences} times in 7 days`;
  if (recurrence === 'isolated') return 'Once in the last 7 days.';
  if (recurrence === 'not_comparable') return 'The record is too general to tell whether this is a repeat.';
  if (recurrence === 'multiple_dealers') return `${times}, affecting ${dealers} dealers.`;
  if (recurrence === 'one_project') return `${times}, all on this project.`;
  if (recurrence === 'one_dealer') return `${times}, all at this dealer.`;
  return `${times}.`;
}

function nextText(level, pattern, next) {
  if (pattern.recovery === 'recovered') return 'It recovers but keeps happening. Investigate the common cause.';
  return level === 'action' ? `Your attention is needed. ${next || ''}`.trim() : next || 'Review the original evidence.';
}

export async function buildGuardianBriefing({ store, now = () => Date.now() }) {
  const rows = (await store.listAssessmentsSince(new Date(now() - WINDOW_MS).toISOString(), MAX_ASSESSMENTS))
    .filter((row) => row.trigger_type === 'automatic_monitoring' && row.status === 'completed' && row.pattern);
  const occurrences = new Map((await store.readOccurrences(rows.map((row) => row.occurrence_id))).map((row) => [row.id, row]));
  const incidents = new Map((await store.readIncidents(rows.map((row) => row.incident_id).filter((id) => id !== 'unlinked'))).map((row) => [row.id, row]));

  const counts = { assessed: rows.length, background: 0, preview: 0, closed: 0, watch: 0 };
  const groups = new Map();
  for (const row of rows) {
    const occ = occurrences.get(row.occurrence_id);
    if (!occ) continue;
    if (row.pattern.impact === 'preview_only') { counts.preview += 1; continue; }
    if (row.pattern.impact === 'background') { counts.background += 1; continue; }
    const incident = incidents.get(row.incident_id) || null;
    if (['resolved', 'dismissed'].includes(incident?.incident_status)) { counts.closed += 1; continue; }
    const signature = failureSignature(occ, assessOccurrence(occ).rule) || row.occurrence_id;
    // Count recurrence across dealers, but never let one completed design
    // remove a different dealer's outstanding action from the briefing.
    const key = JSON.stringify([signature,occ.account_id,occ.project_id,occ.version_id]);
    const group = groups.get(key) || [];
    group.push({ row, occ, incident });
    groups.set(key, group);
  }

  const items = [];
  for (const group of groups.values()) {
    group.sort((a, b) => (a.occ.timestamp < b.occ.timestamp ? 1 : -1));
    const { row, occ, incident } = group[0];
    const types = recoveryEvidenceTypes(occ);
    const operations = row.pattern.recovery !== 'recovered' && occ.project_id && types.length
      ? await store.listCompletedOperations(occ.project_id, types, occ.timestamp) : [];
    const recovery = row.pattern.recovery === 'recovered' ? 'recovered'
      : recoveryOf(occ, { incident, operations, matches: group.map((entry) => entry.occ) });
    const pattern = { ...row.pattern, recovery };
    const level = attentionOf(pattern);
    if (!(level in ORDER)) { counts.watch += 1; continue; }
    // The recorded block is answered first by the rules. Ask again without it, so a
    // cause the same evidence supports is still stated.
    const cause = assessOccurrence({ ...occ, user_blocked: null });
    const known = CAUSE_RULES.has(cause.rule);
    items.push({
      level,
      occurrence_id: occ.id,
      incident_id: occ.incident_id || null,
      reference: row.incident_reference,
      at: occ.timestamp,
      what: headline(occ, row.deterministic_finding),
      dealer: occ.account_name || occ.dealer_name || null,
      project: occ.project_name || null,
      impact: IMPACT[pattern.impact],
      recovered: recovery === 'recovered',
      recovery: RECOVERY[recovery],
      recurrence: recurrenceText(pattern),
      cause: known ? cause.finding : null,
      uncertain: known ? cause.unknown : row.deterministic_unknown,
      next: nextText(level, pattern, known ? cause.next : row.deterministic_next),
      email: incident?.notification_status || null,
    });
  }
  items.sort((a, b) => ORDER[a.level] - ORDER[b.level] || (a.at < b.at ? 1 : -1));

  return {
    items: items.slice(0, MAX_ITEMS),
    more: Math.max(0, items.length - MAX_ITEMS),
    counts,
    emailFailures: [...incidents.values()].filter((row) => row.notification_status === 'failed').length,
    truncated: rows.length >= MAX_ASSESSMENTS,
  };
}