/**
 * designContextExistingEvidence.js (shared)
 * -------------------------------------------
 * Before the designer is asked to explain a design decision, ADI checks whether
 * the answer already exists in the evidence it holds:
 *
 *   - the approved Client Brief (the client's own stated requirements and reasons)
 *   - the Installer's Comments (the installer's professional direction)
 *   - ADI's own applied recommendations (seating applied through Improve Bass
 *     Seating Position; subwoofer placement and electronic settings applied
 *     through the ADI Optimisation Plan)
 *
 * (Saved Design Context answers and verified engineering evidence are handled
 * by the partition and fact-contradiction guards in the discovery path.)
 *
 * Rules:
 *   - ADI never asks the designer to explain a decision ADI itself recommended.
 *     That is recognised ONLY from durable apply provenance. Matching coordinates
 *     alone are never accepted as proof that ADI recommended something.
 *   - A Client Brief or Installer's Comments statement answers a question only
 *     when it states a REASON beside the decision's own subject. A bare mention
 *     does not, so a genuinely open question is still asked.
 *   - Nothing here is ever recorded as an answer, and nothing here becomes
 *     designer intent. It only decides that a question is unnecessary.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { installerExplainsQuestion } from '../installerDirection.js';

export const EXISTING_EVIDENCE_SOURCE = Object.freeze({
  ADI_RECOMMENDATION: 'adi_recommendation',
  CLIENT_BRIEF: 'client_brief',
  INSTALLER_COMMENTS: 'installer_comments',
});

function parseMaybe(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The approved Client Brief as plain text, or '' when there is none or it cannot be read.
 * The brief is stored as { summary: { section: text }, revision }; only the text is used.
 */
export function clientBriefText(project) {
  const stored = parseMaybe(project?.approved_client_brief);
  const summary = stored && typeof stored.summary === 'object' ? stored.summary : null;
  if (!summary) return '';
  return Object.values(summary).filter((value) => typeof value === 'string' && value.trim()).join('\n');
}

/**
 * The design areas whose current state ADI itself recommended and the designer
 * applied. Read only from durable apply provenance on the saved design.
 *
 * @returns {Set<string>} a subset of 'seating' | 'subwoofers'
 */
export function adiRecommendedAreas(version, project = null) {
  const areas = new Set();
  const state = parseMaybe(version?.design_state) || {};

  const seating = parseMaybe(state.applied_seating_provenance)
    || parseMaybe(state.appliedSeatingProvenance)
    || parseMaybe(project?.appliedSeatingProvenance);
  if (seating && seating.stageKey === 'seating_positions' && seating.appliedFingerprint) {
    areas.add('seating');
  }

  const plan = parseMaybe(state.optimiser_plan) || parseMaybe(state.optimiserPlan);
  const records = Array.isArray(plan?.appliedLeverRecords) ? plan.appliedLeverRecords : [];
  for (const record of records) {
    // Only an apply that is still in force counts; an undone one is the designer's own design.
    if (!record || record.direction !== 'to' || record.undoneAt) continue;
    const kinds = [record.leverKey, ...(Array.isArray(record.beforeValues) ? record.beforeValues.map((c) => c?.lever) : [])]
      .filter((value) => typeof value === 'string')
      .join(' ');
    if (/seat/i.test(kinds)) areas.add('seating');
    else if (/place|position|delay|gain|polarity|phase|sub/i.test(kinds)) areas.add('subwoofers');
  }
  return areas;
}

/**
 * Whether existing evidence already answers a question.
 *
 * @param {Object} question — a discovered question ({ question_id, area, ... })
 * @param {Object} context
 * @param {Object} context.version — the ProjectVersion
 * @param {Object} [context.project] — the parent Project
 * @param {string} [context.installerText] — Installer's Comments that apply to this version
 * @returns {string|null} the EXISTING_EVIDENCE_SOURCE that answers it, or null
 */
export function existingEvidenceAnswering(question, { version = null, project = null, installerText = '' } = {}) {
  if (adiRecommendedAreas(version, project).has(question?.area)) return EXISTING_EVIDENCE_SOURCE.ADI_RECOMMENDATION;
  if (installerExplainsQuestion(question, installerText)) return EXISTING_EVIDENCE_SOURCE.INSTALLER_COMMENTS;
  if (installerExplainsQuestion(question, clientBriefText(project))) return EXISTING_EVIDENCE_SOURCE.CLIENT_BRIEF;
  return null;
}

/**
 * Split discovered questions into the ONE to present (the most relevant, which is
 * the first in discovery priority order), the rest deferred to later reviews, and
 * those existing evidence already answers.
 */
export function selectQuestionToPresent(questions, context) {
  const open = [];
  const covered = [];
  for (const question of Array.isArray(questions) ? questions : []) {
    const source = existingEvidenceAnswering(question, context);
    if (source) covered.push({ question_id: question.question_id, source });
    else open.push(question);
  }
  return { presented: open.slice(0, 1), deferred: open.slice(1), covered };
}