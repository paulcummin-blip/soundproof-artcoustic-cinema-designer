// buildElectronicSummary.js
// ---------------------------------------------------------------------------
// Private Engineering Review (Phase 1): the compact electronic optimisation
// result worth keeping from a saved optimiser plan.
//
// Pure and read-only. The saved plan is 85-490 KB (candidate decisions, lever
// ledgers, runtime breakdowns); the review keeps the decision, its settings, the
// before/after effect and the baseline: about 5 KB. Nothing is recalculated.
// ---------------------------------------------------------------------------

const DECISION_KEYS = [
  "decision", "reason", "statement", "objective", "objectiveLabel", "candidateId", "tuning",
  "before", "after", "improvement", "damage", "tradeOff", "tradeOffDecision", "settings",
  "offsetStatement", "limitingSeat", "inRoomNote",
];
const COMBINED_KEYS = ["evaluated", "candidateId", "coordinates", "tuning", "effect", "seats"];

const pick = (source, keys) => {
  if (!source || typeof source !== "object") return null;
  const out = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
};

/**
 * @param {object|null} plan — the saved optimiser plan for a version
 * @returns {object|null} a JSON-safe electronic result, or null when the plan
 *   carries no completed electronic evaluation
 */
export function buildElectronicSummary(plan) {
  if (!plan || plan.completion?.complete !== true) return null;
  const calibration = pick(plan.calibrationDecision, DECISION_KEYS);
  const combined = plan.combined?.evaluated ? pick(plan.combined, COMBINED_KEYS) : null;
  if (!calibration?.decision && !combined) return null;
  const planKey = `${plan.designFingerprint || ""}#${plan.savedAt || ""}`;
  if (planKey === "#") return null;
  return JSON.parse(JSON.stringify({
    plan_key: planKey,
    saved_at: plan.savedAt ?? null,
    outcome: plan.completion?.outcome ?? null,
    candidate_kind: plan.candidateKind ?? null,
    decision_applied: typeof plan.decisionApplied === "boolean" ? plan.decisionApplied : null,
    target: plan.target ?? null,
    layout_counts: plan.layoutCounts ?? null,
    baseline: plan.baseline ?? null,
    calibration,
    combined,
    applied_levers: Array.isArray(plan.appliedLeverRecords) ? plan.appliedLeverRecords : [],
  }));
}