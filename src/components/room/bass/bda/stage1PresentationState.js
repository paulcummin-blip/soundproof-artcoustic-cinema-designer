// stage1PresentationState.js
// ---------------------------------------------------------------------------
// The descriptive recommendation state shown for one Stage 1 arrangement.
//
//   recommended   every existing qualification criterion is met
//   primary       RSP and Primary criteria are met; only Secondary seating still
//                 requires further optimisation
//   optimise      the RSP or a Primary criterion is not met
//   unable        evidence is insufficient
//
// DISPLAY ONLY. Derived from the verdict and evidence the option already
// carries (the same rows the comparison table shows). It changes no
// qualification result, threshold, tier, ranking, RP22 grade or Apply
// behaviour: a "primary" arrangement is still Not Recommended acoustically in
// the verdict; this only describes why, so a Secondary-seat limit does not read
// the same as a failure at the Reference Seating Position or Primary area.
// ---------------------------------------------------------------------------

import { buildEvidenceRows } from "./stage1QualificationDisplay";

export const PRESENTATION_STATE = {
  RECOMMENDED: "recommended",
  PRIMARY: "primary",
  OPTIMISE: "optimise",
  UNABLE: "unable",
};

// Dealer-facing wording: acoustic design advice, not a pass/fail certificate.
// The exact qualification criteria stay in the methodology and Engineering Mode.
export const PRESENTATION_LABEL = {
  recommended: "Good performance",
  primary: "Good performance at primary seating",
  optimise: "Could be improved",
  unable: "Not yet assessed",
};

const AREA_TEXT = { rsp: "the RSP", primary: "primary seating", secondary: "secondary seating" };
const AREA_ORDER = ["rsp", "primary", "secondary"];

/**
 * Where an arrangement could be improved, in natural words, from the failures the
 * existing qualification already recorded. "" when there is nothing to improve or
 * the evidence is unavailable. Presentation only.
 * @param {object|null} recommendation — verdict from buildRecommendationVerdict
 */
export function presentationDetailOfRecommendation(recommendation) {
  if (recommendation?.status !== "not_recommended" || !recommendation.evidence) return "";
  const groups = new Set((recommendation.evidence.failures || []).map((f) => f.group));
  const areas = AREA_ORDER.filter((g) => groups.has(g)).map((g) => AREA_TEXT[g]);
  if (!areas.length) return "";
  const joined = areas.length > 1 ? `${areas.slice(0, -1).join(", ")} and ${areas[areas.length - 1]}` : areas[0];
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)} could be improved`;
}

/** @param {object|null} recommendation — verdict from buildRecommendationVerdict */
export function presentationStateOfRecommendation(recommendation) {
  const status = recommendation?.status;
  if (status === "recommended") return PRESENTATION_STATE.RECOMMENDED;
  if (status !== "not_recommended" || !recommendation.evidence) return PRESENTATION_STATE.UNABLE;

  const failures = recommendation.evidence.failures || [];
  const onlySecondary = failures.length > 0 && failures.every((f) => f.group === "secondary");
  if (!onlySecondary) return PRESENTATION_STATE.OPTIMISE;

  const rows = buildEvidenceRows(recommendation);
  const row = (id) => rows.find((r) => r.id === id);
  const primaryOk = row("rsp")?.status === "pass" && ["pass", "none"].includes(row("primary")?.status);
  return primaryOk && row("secondary")?.status === "fail" ? PRESENTATION_STATE.PRIMARY : PRESENTATION_STATE.OPTIMISE;
}

/** @param {object|null} option — a Stage 1 option ({ ready, recommendation }) */
export function presentationStateOf(option) {
  if (!option?.ready) return PRESENTATION_STATE.UNABLE;
  return presentationStateOfRecommendation(option.recommendation);
}