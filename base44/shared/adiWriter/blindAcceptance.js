/**
 * blindAcceptance.js (shared)
 * ---------------------------
 * ADI-WRITER-02. HOW THE COMPARISON IS JUDGED WITHOUT KNOWING WHO WROTE IT.
 *
 * A score is only worth having if the reader cannot see which model produced the
 * draft. So the drafts are relabelled before anyone reads them, the labels carry no
 * hint of provider or model, and the mapping back to the candidate is returned
 * separately so it can be withheld until scoring is complete.
 *
 * THE CRITERIA are the twelve the workstream named, plus the two that decide the
 * outcome rather than contributing to it:
 *
 *   - FACTUAL AND ENGINEERING FAILURES ARE DISQUALIFYING. A draft that states a
 *     result the evidence does not carry, cites a claim it does not hold, or
 *     survives only by breaking a protection is not scored at all. It is excluded
 *     with its reason, because a beautifully written untrue document is worse than
 *     a plain true one.
 *   - COST IS RECORDED AND NEVER DECIDES. Latency, tokens and cost are reported
 *     beside the writing scores and are not part of the ranking.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

/** The twelve writing criteria, each scored 1 to 5. */
export const SCORING_CRITERIA = Object.freeze([
  { key: 'natural_british_english', label: 'Natural British English' },
  { key: 'individuality', label: 'Individuality' },
  { key: 'understanding_of_cinema', label: 'Understanding of cinema' },
  { key: 'product_knowledge', label: 'Product knowledge and justification' },
  { key: 'commercial_confidence', label: 'Commercial confidence' },
  { key: 'customer_relevance', label: 'Customer relevance' },
  { key: 'technical_detail', label: 'Appropriate technical detail' },
  { key: 'repetition', label: 'Freedom from repetition' },
  { key: 'editorial_quality', label: 'Editorial quality' },
  { key: 'dealer_usefulness', label: 'Dealer usefulness' },
  { key: 'persuasiveness', label: 'Persuasiveness' },
  { key: 'engineering_credibility', label: 'Engineering credibility' },
]);

/** The score a draft must reach to be considered at all. */
export const DISQUALIFYING = 'disqualified';

/**
 * Relabel the drafts so a reader cannot see who wrote them.
 *
 * The label is a sequence within each fixture, assigned in a stable but
 * candidate-neutral order, so two drafts of the same design are never adjacent in a
 * way that reveals which came first.
 *
 * @param {Array<Object>} records — runEvaluationRound output records
 * @returns {{ blinded: Array<Object>, key: Object }} the drafts to score, and the
 *   mapping to withhold until scoring is complete
 */
export function blindDrafts(records = []) {
  const listed = Array.isArray(records) ? records : [];
  const byFixture = new Map();
  for (const record of listed) {
    if (!record || record.skipped === true || !record.draft) continue;
    if (!byFixture.has(record.fixture_id)) byFixture.set(record.fixture_id, []);
    byFixture.get(record.fixture_id).push(record);
  }

  const blinded = [];
  const key = {};
  for (const [fixtureId, group] of byFixture) {
    // Deterministic, candidate-neutral ordering: by the draft's own text, so the
    // sequence reveals nothing about which model produced it.
    const ordered = [...group].sort((a, b) => {
      const left = JSON.stringify(a.draft?.sections ?? '').length;
      const right = JSON.stringify(b.draft?.sections ?? '').length;
      return left - right;
    });
    ordered.forEach((record, index) => {
      const code = `${fixtureId.toUpperCase()}-DRAFT-${String(index + 1).padStart(2, '0')}`;
      blinded.push({
        code,
        fixture_id: fixtureId,
        // The copy alone. No candidate id, no provider, no model, no duration.
        sections: record.draft?.sections ?? [],
      });
      key[code] = {
        candidate_id: record.candidate_id,
        provider: record.provider,
        requested_model: record.requested_model ?? null,
        returned_model: record.provider_metadata?.returned_model ?? null,
        prompt_profile: record.prompt_profile,
        valid: record.valid === true,
      };
    });
  }

  return { blinded, key };
}

/** One empty score sheet for a blinded draft. */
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
 * Validate one returned score sheet: every criterion scored, or a stated
 * disqualification. A half-filled sheet is never averaged.
 */
export function validateScoreSheet(sheet) {
  const reasons = [];
  if (!sheet?.code) reasons.push('no_code');
  if (sheet?.disqualified === true) {
    if (!sheet?.disqualification_reason) reasons.push('disqualification_without_reason');
    return { usable: reasons.length === 0, reasons };
  }
  for (const criterion of SCORING_CRITERIA) {
    const value = Number(sheet?.scores?.[criterion.key]);
    if (!Number.isFinite(value) || value < 1 || value > 5) reasons.push(`unscored:${criterion.key}`);
  }
  return { usable: reasons.length === 0, reasons };
}

/**
 * Aggregate a set of completed sheets, then reveal the key.
 *
 * @param {Object} input
 * @param {Array<Object>} input.sheets — completed score sheets
 * @param {Object} input.key — blindDrafts output key
 * @param {Object} [input.records] — the run records, for latency/usage/cost
 * @returns {Object} the ranking, the excluded drafts and the recorded costs
 */
export function aggregateScores({ sheets = [], key = {}, records = [] } = {}) {
  const byCandidate = new Map();
  const excluded = [];

  for (const sheet of sheets) {
    const checked = validateScoreSheet(sheet);
    const identity = key?.[sheet?.code] || null;
    if (!identity) continue;
    if (sheet.disqualified === true) {
      excluded.push({ code: sheet.code, candidate_id: identity.candidate_id, reason: sheet.disqualification_reason });
      continue;
    }
    if (!checked.usable) continue;
    const entry = byCandidate.get(identity.candidate_id) || { candidate_id: identity.candidate_id, scores: {}, count: 0, total: 0 };
    for (const criterion of SCORING_CRITERIA) {
      const value = Number(sheet.scores[criterion.key]);
      entry.scores[criterion.key] = (entry.scores[criterion.key] || 0) + value;
    }
    entry.count += 1;
    entry.total += SCORING_CRITERIA.reduce((sum, criterion) => sum + Number(sheet.scores[criterion.key]), 0);
    byCandidate.set(identity.candidate_id, entry);
  }

  const ranking = [...byCandidate.values()]
    .map((entry) => ({
      candidate_id: entry.candidate_id,
      drafts_scored: entry.count,
      mean_total: entry.count > 0 ? Number((entry.total / entry.count).toFixed(2)) : null,
      criteria_means: Object.fromEntries(SCORING_CRITERIA.map((criterion) => [
        criterion.key,
        entry.count > 0 ? Number((entry.scores[criterion.key] / entry.count).toFixed(2)) : null,
      ])),
    }))
    .sort((a, b) => (b.mean_total ?? 0) - (a.mean_total ?? 0));

  // Cost and latency are reported, never ranked.
  const costs = (Array.isArray(records) ? records : [])
    .filter((record) => record && record.skipped !== true)
    .map((record) => ({
      candidate_id: record.candidate_id,
      fixture_id: record.fixture_id,
      duration_ms: record.provider_metadata?.duration_ms ?? null,
      usage: record.usage ?? null,
      cost: record.cost ?? null,
    }));

  return { ranking, excluded, costs };
}

export default blindDrafts;