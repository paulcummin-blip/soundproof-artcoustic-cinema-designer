// stage1RecommendationVerdict.js
// ---------------------------------------------------------------------------
// ADI-03: turns a Stage 1 quantity result plus its pinned finalist into the
// recommendation verdict shown on a card.
//
//   recommended      a practical arrangement qualified
//   not_recommended  every assessed practical arrangement completed assessment
//                    and none qualified
//   unable           evidence or the search is incomplete (never a pass)
//
// Read-only. Reuses the qualification record computed during refinement; it
// recalculates nothing and changes no RP22 grade or threshold.
// ---------------------------------------------------------------------------

import {
  QUALIFICATION_CRITERIA_VERSION,
  QUALIFICATION_STATUS,
  RECOMMENDATION_STATUS,
  selectPreferredQuantity,
  selectBestAvailableQuantity,
  bestAvailableScore,
} from "../stage1/stage1AcousticQualification";

const LEGACY_REASON = "This saved discovery has no acoustic qualification evidence. Re-run the layout search.";

export function buildRecommendationVerdict(result, finalist, evidenceKey, ready) {
  const q = finalist?.qualification;
  const valid = Boolean(ready && q && q.version === QUALIFICATION_CRITERIA_VERSION && q.key && q.key === evidenceKey);
  const base = { provisional: true, band: q?.band || null, summary: result?.qualificationSummary || null };
  // The values that decided the verdict, for display. Only ever the finalist's
  // own keyed qualification, and only when it completed assessment.
  const evidence = valid && q.status !== QUALIFICATION_STATUS.UNABLE
    ? { p19: q.p19, p20: q.p20, failures: q.failures || [], limit: q.p20Limit?.provisionalDb ?? null }
    : null;
  base.evidence = evidence;

  if (!valid) {
    return { ...base, status: RECOMMENDATION_STATUS.UNABLE, reasons: [q?.unableReason || LEGACY_REASON], worstDeviationDb: null };
  }
  // The search status is authoritative: a quantity is only Not Recommended once
  // every assessed practical candidate completed assessment and none qualified.
  const searchStatus = result?.recommendationStatus || null;
  if (searchStatus === RECOMMENDATION_STATUS.UNABLE || q.status === QUALIFICATION_STATUS.UNABLE) {
    const incomplete = result?.qualificationSummary?.unable > 0
      ? "One or more practical arrangements could not be fully assessed, so the search is incomplete."
      : q.unableReason;
    return { ...base, status: RECOMMENDATION_STATUS.UNABLE, reasons: [incomplete || LEGACY_REASON], worstDeviationDb: null };
  }
  if (searchStatus && searchStatus !== RECOMMENDATION_STATUS.RECOMMENDED && searchStatus !== RECOMMENDATION_STATUS.NOT_RECOMMENDED) {
    return { ...base, status: RECOMMENDATION_STATUS.UNABLE, reasons: [LEGACY_REASON], worstDeviationDb: null };
  }
  if (q.status === QUALIFICATION_STATUS.QUALIFIES && searchStatus !== RECOMMENDATION_STATUS.NOT_RECOMMENDED) {
    return { ...base, status: RECOMMENDATION_STATUS.RECOMMENDED, reasons: [], worstDeviationDb: q.worstDeviationDb };
  }
  return {
    ...base,
    status: RECOMMENDATION_STATUS.NOT_RECOMMENDED,
    reasons: (q.failures || []).map((f) => f.text),
    worstDeviationDb: q.worstDeviationDb,
  };
}

/** Flag the preferred practical solution among qualifying options (in place). */
export function markPreferredPractical(options) {
  const entries = (options || []).filter(Boolean).map((o) => ({
    quantity: o.quantity,
    status: o.recommendation?.status,
    worstDeviationDb: o.recommendation?.worstDeviationDb,
  }));
  const preferred = selectPreferredQuantity(entries);
  // Annotation only: how the preferred quantity compares with the smallest
  // qualifying one, so the dealer can see the actual acoustic benefit.
  const qualifying = entries.filter((e) => e.status === "recommended" && Number.isFinite(e.worstDeviationDb))
    .sort((a, b) => a.quantity - b.quantity);
  const smallest = qualifying[0] || null;
  const preferredEntry = qualifying.find((e) => e.quantity === preferred) || null;
  const larger = qualifying.filter((e) => smallest && e.quantity > smallest.quantity);
  (options || []).forEach((o) => {
    if (!o?.recommendation) return;
    let preference = null;
    if (o.quantity === preferred && preferredEntry && smallest) {
      preference = preferredEntry.quantity === smallest.quantity
        ? { basis: "smallest", worstDeviationDb: preferredEntry.worstDeviationDb,
            largerWorstDeviationDb: larger.length ? Math.min(...larger.map((e) => e.worstDeviationDb)) : null }
        : { basis: "benefit", worstDeviationDb: preferredEntry.worstDeviationDb,
            comparedQuantity: smallest.quantity, comparedWorstDeviationDb: smallest.worstDeviationDb };
    }
    o.recommendation = { ...o.recommendation, preferred: o.quantity === preferred, preference };
  });
  markRecommendationTiers(options, preferred);
  return options;
}

// ADI-02: presentation tier for every card. The underlying verdict status is
// never altered: a Best Available card is still Not Recommended acoustically.
//   preferred | recommended | best_available | less_suitable | unable
function markRecommendationTiers(options, preferredQuantity) {
  const list = (options || []).filter((o) => o?.recommendation);
  const anyQualifies = list.some((o) => o.recommendation.status === RECOMMENDATION_STATUS.RECOMMENDED);
  const scored = list
    .filter((o) => o.recommendation.status === RECOMMENDATION_STATUS.NOT_RECOMMENDED && o.ready)
    .map((o) => ({ quantity: o.quantity, score: bestAvailableScore(o.recommendation.evidence) }));
  const bestQuantity = anyQualifies ? null : selectBestAvailableQuantity(scored);
  list.forEach((o) => {
    const rec = o.recommendation;
    let tier;
    if (rec.status === RECOMMENDATION_STATUS.UNABLE) tier = "unable";
    else if (rec.status === RECOMMENDATION_STATUS.RECOMMENDED) tier = o.quantity === preferredQuantity ? "preferred" : "recommended";
    else if (bestQuantity !== null && o.quantity === bestQuantity) tier = "best_available";
    else tier = "less_suitable";
    const preference = tier === "best_available"
      ? { basis: "best_available", worstDeviationDb: rec.worstDeviationDb }
      : rec.preference;
    o.recommendation = { ...rec, tier, preference };
  });
}

/**
 * True only when real evidence shows no arrangement qualifies and a Best
 * Available arrangement was identified from validly assessed candidates.
 */
export function showChallengingRoomAdvisory(options) {
  const list = (options || []).filter((o) => o?.recommendation);
  if (list.some((o) => o.recommendation.status === RECOMMENDATION_STATUS.RECOMMENDED)) return false;
  return list.some((o) => o.recommendation.tier === "best_available");
}