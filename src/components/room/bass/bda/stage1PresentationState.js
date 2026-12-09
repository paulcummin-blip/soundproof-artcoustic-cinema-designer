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

export const PRESENTATION_LABEL = {
  recommended: "Recommended",
  primary: "Recommended for primary seating",
  optimise: "Further optimisation required",
  unable: "Unable to assess",
};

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