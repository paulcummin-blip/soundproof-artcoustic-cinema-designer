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
} from "../stage1/stage1AcousticQualification";
import { rankAcousticEvidence } from "./stage1AcousticRanking";
import { resolveSimplerLayoutPreference } from "./stage1SimplerLayoutPreference";
import { resolvePracticalNotes } from "./stage1PracticalAdvice";

const LEGACY_REASON = "This saved discovery has no acoustic qualification evidence.";

export function buildRecommendationVerdict(result, finalist, evidenceKey, ready) {
  const q = finalist?.qualification;
  const valid = Boolean(ready && q && q.version === QUALIFICATION_CRITERIA_VERSION && q.key && q.key === evidenceKey);
  const base = { provisional: true, band: q?.band || null, summary: result?.qualificationSummary || null };
  // The values that decided the verdict, for display. Only ever the finalist's
  // own keyed qualification, and only when it completed assessment.
  // responseQuality is each seat's own response against the target (M-005). A
  // finalist saved before that evidence existed carries none, and the measure is
  // then simply not compared (it is never estimated from the 20-80 Hz preview).
  const evidence = valid && q.status !== QUALIFICATION_STATUS.UNABLE
    ? { p19: q.p19, p20: q.p20, failures: q.failures || [], limit: q.p20Limit?.provisionalDb ?? null, seatResults: q.seatResults || null, responseQuality: q.responseQuality || null }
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

/**
 * Set each card's tier (in place).
 *
 *   recommended      qualifies (meets the criteria). EVERY qualifying
 *                    arrangement is Recommended; none is ranked above another.
 *   best_available   highest acoustic rank when NONE qualifies; the criteria
 *                    are not met
 *   less_suitable    does not qualify and ranks below the best available
 *   unable           evidence or the search is incomplete
 *
 * Qualifying arrangements are not ranked against each other: each is a
 * recommended option with its own evidence. Whether an additional location earns
 * its place over a simpler one is a separate, evidence-based statement
 * (stage1SimplerLayoutPreference) that never alters a tier. Only when nothing qualifies is the
 * best available acoustic result identified, on one ordering
 * (stage1AcousticRanking): the existing unrounded order, with the guarded
 * cancellation preference where justified. Subwoofer quantity is never a ranking
 * factor: ADI reports engineering evidence, the dealer explains the options and
 * the client makes the commercial decision.
 *
 * The verdict status itself is never altered: a Best Available card is still
 * Not Recommended acoustically. Arrangements that display identical whole-dB
 * values share a rank and a tier and say so.
 */
export function markAcousticRanking(options) {
  const list = (options || []).filter((o) => o?.recommendation);
  const anyQualifies = list.some((o) => o.recommendation.status === RECOMMENDATION_STATUS.RECOMMENDED);
  const assessed = list.filter(o => o.ready && o.recommendation.status !== RECOMMENDATION_STATUS.UNABLE);
  const ranks = assessed.some(o => o.primaryCancellations === null) ? new Map()
    : rankAcousticEvidence(assessed.map(o => ({ quantity: o.quantity, evidence: o.recommendation.evidence, option: o })));
  list.forEach((o) => {
    const rec = o.recommendation;
    const rank = ranks.get(o.quantity);
    const acousticRank = rec.status === RECOMMENDATION_STATUS.NOT_RECOMMENDED && (!anyQualifies || rank?.rank === 1)
      ? rank || null : null;
    const top = acousticRank?.rank === 1;
    let tier;
    if (rec.status === RECOMMENDATION_STATUS.UNABLE) tier = "unable";
    else if (rec.status === RECOMMENDATION_STATUS.RECOMMENDED) tier = "recommended";
    else tier = top ? "best_available" : "less_suitable";
    o.recommendation = { ...rec, tier, acousticRank };
  });
  // The practical preference for the simpler layout is stated beside the tiers,
  // never instead of them: no tier, rank or verdict above is changed by it.
  const simplerLayout = resolveSimplerLayoutPreference(options);
  // Practical observations about arrangements in a lower state are recorded the same way:
  // advice only, never a state, tier or preference.
  const practicalNotes = resolvePracticalNotes(options, simplerLayout);
  list.forEach((o) => { o.recommendation = { ...o.recommendation, simplerLayout, practicalNotes }; });
  return options;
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