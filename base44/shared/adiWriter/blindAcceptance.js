/**
 * blindAcceptance.js (shared)
 * ---------------------------
 * ADI-WRITER-02A. HOW THE COMPARISON IS JUDGED WITHOUT KNOWING WHO WROTE IT.
 *
 * A score is only worth having if the reader cannot see which model produced the
 * draft. So three separate things happen, in this order:
 *
 *   1. THE ORDER IS RANDOMISED ONCE PER ROUND, before anything is generated, from
 *      the round's own identifier. Every version keeps that number for the whole
 *      review, across a refresh, a reopen and a different browser, because the
 *      order is recomputed from the same identifier rather than stored as a list
 *      that could drift.
 *   2. THE DRAFTS ARE LABELLED "Version 1" TO "Version 6" AND NOTHING ELSE. No
 *      provider, no model, no candidate identity, no prompt type, no generation
 *      time, no reasoning setting, no cost and no editorial-pass identity.
 *   3. THE ANSWER KEY NEVER TRAVELS WITH THEM. The mapping back to the candidate
 *      stays with the caller, is stored server-side, and is only returned by the
 *      separate reveal action.
 *
 * THE CRITERIA are the nine the workstream named, each scored 1 to 10, plus the two
 * things that decide the outcome rather than contribute to it:
 *
 *   - FACTUAL AND ENGINEERING VALIDITY IS ASSESSED SEPARATELY. A draft that states a
 *     result the evidence does not carry, cites a claim it does not hold, or
 *     survives only by breaking a protection is disqualified rather than scored,
 *     and it is never hidden or silently repaired: the original output is kept and
 *     its validation outcome recorded, so the weakness can be identified.
 *   - COST IS RECORDED AND NEVER DECIDES.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { COMMERCIAL_SECTIONS } from '../reportDesignIntent/commercialNarrative.js';

/** The nine writing criteria, each scored 1 to 10. */
export const SCORING_CRITERIA = Object.freeze([
  { key: 'natural_british_english', label: 'Natural British English' },
  { key: 'cinema_understanding', label: 'Cinema design understanding' },
  { key: 'individuality', label: 'Individuality' },
  { key: 'product_justification', label: 'Product understanding and justification' },
  { key: 'commercial_confidence', label: 'Commercial confidence' },
  { key: 'customer_relevance', label: 'Customer relevance' },
  { key: 'clarity_conciseness', label: 'Clarity and conciseness' },
  { key: 'persuasiveness', label: 'Persuasiveness' },
  { key: 'dealer_usefulness', label: 'Overall usefulness to a professional dealer' },
]);

/** The scale every criterion is scored on. */
export const SCORE_MIN = 1;
export const SCORE_MAX = 10;

/** The label a version carries. Never a candidate, a provider or a model. */
export function versionLabel(index) {
  return `Version ${index + 1}`;
}

/** A small deterministic hash, so the same round always yields the same order. */
function hashSeed(text) {
  let h = 2166136261;
  const source = String(text ?? '');
  for (let i = 0; i < source.length; i += 1) {
    h ^= source.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: deterministic, and independent of any library. */
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The version order for one round: every candidate given a version number, in an
 * order that reveals nothing and is stable for the life of the round.
 *
 * @param {Object} input
 * @param {Array<string>} input.candidateIds — every candidate taking part
 * @param {string} input.roundId — the round's own identifier, which seeds the order
 * @returns {Array<{ code: string, index: number, candidate_id: string }>}
 */
export function versionOrder({ candidateIds = [], roundId = '' } = {}) {
  const listed = [...new Set((Array.isArray(candidateIds) ? candidateIds : []).filter(Boolean))];
  const random = seededRandom(hashSeed(roundId || 'round'));
  const shuffled = [...listed];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.map((candidateId, index) => ({
    code: versionLabel(index),
    index: index + 1,
    candidate_id: candidateId,
  }));
}

/** The six section headings, in the order the report reads them. */
export const SECTION_HEADINGS = Object.freeze(
  COMMERCIAL_SECTIONS.map((entry) => ({ section: entry.section, label: entry.label })),
);

/** One draft's sections, with their normal headings and nothing else. */
export function presentedSections(sections = []) {
  const listed = Array.isArray(sections) ? sections : [];
  const byId = new Map(listed.map((row) => [row?.section, row]));
  return SECTION_HEADINGS.map((heading) => {
    const row = byId.get(heading.section) || null;
    const text = typeof row?.text === 'string' ? row.text.trim() : '';
    return {
      section: heading.section,
      label: heading.label,
      text: text.length > 0 ? text : null,
      present: text.length > 0,
    };
  });
}

/**
 * What a reviewer may see: the versions, their words, and whether the engineering
 * held. No identity of any kind.
 *
 * @param {Object} input
 * @param {Array<Object>} input.order — versionOrder output
 * @param {Object} input.results — code → stored candidate result
 * @returns {Array<Object>}
 */
export function blindRound({ order = [], results = {} } = {}) {
  return (Array.isArray(order) ? order : []).map((entry) => {
    const stored = results?.[entry.code] || null;
    const available = stored?.state === 'complete' && Array.isArray(stored?.sections) && stored.sections.length > 0;
    return {
      code: entry.code,
      index: entry.index,
      available,
      // Where this version has got to. A state is not an identity.
      state: stored?.state ?? 'pending',
      // A version that could not be written says so, in its own anonymous terms: the
      // stored provider error is never shown here, because it names the provider.
      unavailable_reason: available ? null : neutralReason(stored),
      sections: available ? presentedSections(stored.sections) : presentedSections([]),
      // Engineering validity is stated separately from the writing score. Whether an
      // editorial pass ran is NOT stated: that would identify the version.
      engineering: {
        valid: stored?.valid === true,
        ...(stored?.raw_response ? { flags: [...new Set((stored.violations || []).map(v => v.code).filter(c => typeof c === 'string' && /^[a-z_]+$/.test(c)))] } : {}),
        violation_count: Array.isArray(stored?.violations) ? stored.violations.length : null,
      },
    };
  });
}

/**
 * Why a version has no draft, in words that cannot identify it. The stored reason may
 * name a provider or a model, so only these three neutral statements are ever shown.
 */
function neutralReason(stored) {
  const state = stored?.state ?? null;
  if (state === 'running') return 'in_progress';
  if (state === 'failed') return 'not_produced';
  return 'not_generated';
}

/** One empty score sheet for one version. */
export function scoreSheet(code) {
  return {
    code,
    scores: Object.fromEntries(SCORING_CRITERIA.map((criterion) => [criterion.key, null])),
    disqualified: false,
    disqualification_reason: null,
    notes: '',
  };
}

/**
 * Validate one returned score sheet: every criterion scored 1 to 10, or a stated
 * disqualification. A half-filled sheet is never averaged.
 */
export function validateScoreSheet(sheet) {
  const reasons = [];
  if (!sheet?.code) reasons.push('no_code');
  if (sheet?.disqualified === true) {
    if (!String(sheet?.disqualification_reason || '').trim()) reasons.push('disqualification_without_reason');
    return { usable: reasons.length === 0, reasons };
  }
  for (const criterion of SCORING_CRITERIA) {
    const value = Number(sheet?.scores?.[criterion.key]);
    if (!Number.isFinite(value) || value < SCORE_MIN || value > SCORE_MAX) reasons.push(`unscored:${criterion.key}`);
  }
  return { usable: reasons.length === 0, reasons };
}

/** The highest score a sheet can reach. */
export const MAX_SHEET_TOTAL = SCORING_CRITERIA.length * SCORE_MAX;

/**
 * Aggregate completed sheets. The answer key is passed in only when the caller is
 * allowed to hold it; without it this reports anonymous totals only.
 */
export function aggregateScores({ sheets = [], key = null, results = {} } = {}) {
  const rows = [];
  const excluded = [];

  for (const sheet of Array.isArray(sheets) ? sheets : []) {
    const checked = validateScoreSheet(sheet);
    if (sheet?.disqualified === true) {
      excluded.push({ code: sheet.code, reason: sheet.disqualification_reason || null });
      continue;
    }
    if (!checked.usable) continue;
    const total = SCORING_CRITERIA.reduce((sum, criterion) => sum + Number(sheet.scores[criterion.key]), 0);
    rows.push({
      code: sheet.code,
      total,
      mean: Number((total / SCORING_CRITERIA.length).toFixed(2)),
      criteria: Object.fromEntries(SCORING_CRITERIA.map((criterion) => [criterion.key, Number(sheet.scores[criterion.key])])),
      notes: String(sheet.notes || ''),
      // Only present once the caller is entitled to it.
      ...(key?.[sheet.code] ? { candidate_id: key[sheet.code].candidate_id } : {}),
      engineering_valid: results?.[sheet.code]?.valid === true,
    });
  }

  rows.sort((a, b) => b.total - a.total);
  return { rows, excluded };
}

/** The preferred version, as the reviewer chose it. */
export function preferredVersion({ preferredCode = null, sheets = [] } = {}) {
  if (preferredCode) return preferredCode;
  const { rows } = aggregateScores({ sheets });
  return rows[0]?.code ?? null;
}

/**
 * THE ANONYMOUS EXPORT.
 *
 * One readable document: the verified design facts, then every version with its
 * number and its six section headings. It carries no answer key, no provider, no
 * model, no cost, no timing and no candidate identifier, because it exists to be
 * sent to somebody else for an independent editorial opinion before the reveal.
 *
 * @param {Object} input
 * @param {Object} input.fixture — the comparison fixture
 * @param {Array<Object>} input.blinded — blindRound output
 * @param {Object|null} [input.scoring] — aggregateScores output, without a key
 * @param {string|null} [input.preferredCode]
 * @param {string} [input.generatedAt]
 */
export function anonymousExportDocument({ fixture = null, blinded = [], scoring = null, preferredCode = null, generatedAt = null } = {}) {
  const summary = fixture?.summary || {};
  const lines = [];

  lines.push('ADI COMMERCIAL WRITING COMPARISON — ANONYMOUS DRAFTS');
  lines.push('=====================================================');
  if (generatedAt) lines.push(`Prepared: ${generatedAt}`);
  lines.push('');
  lines.push('Anonymous versions of the same six-section commercial narrative for one cinema.');
  lines.push('The writers are not identified in this document. Every version was given the');
  lines.push('same verified engineering evidence and the same commercial objectives.');
  lines.push('');

  lines.push('THE CINEMA (verified engineering facts, anonymised)');
  lines.push('---------------------------------------------------');
  for (const [key, label] of [
    ['room', 'Room'],
    ['screen', 'Display'],
    ['seating', 'Seating'],
    ['system', 'System'],
  ]) {
    if (summary[key]) lines.push(`${label}: ${summary[key]}`);
  }
  if (Array.isArray(summary.products) && summary.products.length > 0) {
    lines.push('Loudspeakers and subwoofers:');
    for (const product of summary.products) lines.push(`  - ${product}`);
  }
  if (Array.isArray(summary.results) && summary.results.length > 0) {
    lines.push('Assessed results (RP22):');
    for (const result of summary.results) lines.push(`  - ${result}`);
  }
  if (Array.isArray(summary.assumptions) && summary.assumptions.length > 0) {
    lines.push('Recorded assumptions:');
    for (const assumption of summary.assumptions) lines.push(`  - ${assumption}`);
  }
  if (Array.isArray(summary.disclosures) && summary.disclosures.length > 0) {
    lines.push('Facts the writing must state honestly:');
    for (const disclosure of summary.disclosures) lines.push(`  - ${disclosure}`);
  }
  lines.push('');

  // What the writers were told about the customer and the design. Without it an
  // independent reviewer cannot judge whether a version answers THIS brief.
  if (typeof summary.customer_brief === 'string' && summary.customer_brief.trim().length > 0) {
    lines.push('THE CUSTOMER\'S BRIEF (the client\'s own words)');
    lines.push('-----------------------------------------');
    lines.push(summary.customer_brief.trim());
    lines.push('');
  }
  if (Array.isArray(summary.design_decisions) && summary.design_decisions.length > 0) {
    lines.push('THE DESIGN DECISIONS RECORDED FOR THIS CINEMA');
    lines.push('--------------------------------------------');
    for (const decision of summary.design_decisions) lines.push(`  - ${decision}`);
    lines.push('');
  }

  lines.push('THE SIX SECTIONS ASKED FOR');
  lines.push('--------------------------');
  for (const heading of SECTION_HEADINGS) lines.push(`  - ${heading.label}`);
  lines.push('');

  for (const version of Array.isArray(blinded) ? blinded : []) {
    lines.push('');
    lines.push('=====================================================================');
    lines.push(version.code.toUpperCase());
    lines.push('=====================================================================');
    if (!version.available) {
      lines.push('No readable sections are available for this version.');
      lines.push('');
      continue;
    }
    lines.push(`Engineering validity: ${version.engineering?.valid ? 'passed the evidence validator' : 'flagged for review. Writing can be scored separately. Do not issue this draft.'}`);
    lines.push('');
    for (const section of version.sections) {
      lines.push(`--- ${section.label} ---`);
      lines.push(section.present ? section.text : '(this section was left out of this version)');
      lines.push('');
    }
  }

  if (scoring && Array.isArray(scoring.rows) && scoring.rows.length > 0) {
    lines.push('');
    lines.push('REVIEWER SCORES (out of 10 per criterion)');
    lines.push('-----------------------------------------');
    lines.push(`Criteria: ${SCORING_CRITERIA.map((criterion) => criterion.label).join('; ')}`);
    for (const row of scoring.rows) {
      lines.push(`${row.code}: ${row.total} of ${MAX_SHEET_TOTAL}${row.notes ? ` — ${row.notes}` : ''}`);
    }
    if (preferredCode) lines.push(`Preferred version: ${preferredCode}`);
    if (Array.isArray(scoring.excluded) && scoring.excluded.length > 0) {
      for (const excluded of scoring.excluded) lines.push(`${excluded.code}: disqualified — ${excluded.reason || 'engineering failure'}`);
    }
    lines.push('');
  }

  lines.push('');
  lines.push('End of anonymous drafts. No writer, provider or model is identified in this document.');

  return {
    filename: `adi-writer-comparison-${fixture?.id || 'fixture'}-anonymous.txt`,
    text: lines.join('\n'),
  };
}

export default blindRound;