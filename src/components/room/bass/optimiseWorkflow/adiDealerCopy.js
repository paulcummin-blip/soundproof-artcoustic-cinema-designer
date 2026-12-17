// adiDealerCopy.js
// ---------------------------------------------------------------------------
// Dealer-facing wording for the ADI result panel. Presentation only: it maps the
// saved physical-gate reason codes to plain language and never decides anything.
//
// Three honest outcomes are kept apart:
//   • NOT REQUIRED  — the physical search was not needed: every applicable RP22
//                     parameter already performs at L2 or better.
//   • COULD NOT BE ASSESSED — evidence needed to judge it was not available.
//   • everything else keeps its existing evidence-based status.
// ---------------------------------------------------------------------------

export const ADI_COPY = Object.freeze({
  CALCULATING: "Calculating bass performance\u2026",
  UPDATING: "Updating bass performance\u2026",
  OPTIMISING: "Optimising bass performance\u2026",
  OPTIMISATION_COMPLETED: "Electronic optimisation completed.",
  NO_FURTHER_IMPROVEMENTS: "No meaningful electronic improvement identified. Existing settings retained.",
  CANDIDATE_NOT_APPLIED: "A proposed electronic adjustment could not be verified, so it was not applied. Existing settings retained.",
  NO_CHANGES_RECOMMENDED: "No changes recommended.",
  ASSESSMENT_FAILED: "Bass assessment could not be completed.",
});

const NOT_REQUIRED = "no-material-limitation";

const COULD_NOT_ASSESS = Object.freeze({
  "missing-evidence": "Not enough performance evidence was available to assess this.",
  "no-applicable-groups": "No assessable seating group was available.",
  "electronics-incomplete": "The electronic assessment did not complete, so this could not be assessed.",
  "no-existing-authority": "No current bass result was available to assess this against.",
  "no-baseline": "No current bass result was available to assess this against.",
});

/** True when the saved reason says the physical change was assessed as unnecessary. */
export const isPhysicalChangeNotRequired = (code) => code === NOT_REQUIRED;

/** True when the saved reason says the physical change genuinely could not be assessed. */
export const isPhysicalChangeUnassessable = (code) => Object.prototype.hasOwnProperty.call(COULD_NOT_ASSESS, code);

/** Plain-language note for a saved gate reason; null for anything unrecognised. */
export function physicalReasonNote(code) {
  if (isPhysicalChangeNotRequired(code)) return "Current performance does not call for a physical change.";
  return COULD_NOT_ASSESS[code] || null;
}

/** An internal reason code looks like "kebab-case-token"; it is never shown as is. */
export const looksLikeReasonCode = (text) => typeof text === "string" && /^[a-z0-9]+(-[a-z0-9]+)+$/.test(text.trim());