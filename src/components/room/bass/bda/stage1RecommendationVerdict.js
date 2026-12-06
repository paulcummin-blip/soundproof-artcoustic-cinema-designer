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
} from "../stage1/stage1AcousticQualification";

const LEGACY_REASON = "This saved discovery has no acoustic qualification evidence. Re-run the layout search.";

export function buildRecommendationVerdict(result, finalist, evidenceKey, ready) {
  const q = finalist?.qualification;
  const valid = Boolean(ready && q && q.version === QUALIFICATION_CRITERIA_VERSION && q.key && q.key === evidenceKey);
  const base = { provisional: true, band: q?.band || null, summary: result?.qualificationSummary || null };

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
  (options || []).forEach((o) => {
    if (o?.recommendation) o.recommendation = { ...o.recommendation, preferred: o.quantity === preferred };
  });
  return options;
}