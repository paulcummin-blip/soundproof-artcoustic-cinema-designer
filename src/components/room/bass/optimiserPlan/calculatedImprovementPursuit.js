// calculatedImprovementPursuit.js
// ---------------------------------------------------------------------------
// HOW A DESIGNER CAN PURSUE A CALCULATED IMPROVEMENT BY HAND.
//
// Presentation only. A calculated improvement has no Apply control, so this turns
// the option's own recorded change (placement / seating movement and per-subwoofer
// tuning) into short steps using controls Sound Proof already has. It calculates
// nothing, adds no control, and states plainly what the application cannot do.
//
// Existing controls it refers to:
//   - System Designer room plan: subwoofers and seats can be moved by dragging.
//   - Advanced Subwoofer Tuning (Bass Response panel, engineering mode only):
//     per-subwoofer Gain, Manual Delay and Polarity.
// ---------------------------------------------------------------------------

const PLACEMENT_KINDS = new Set(["Subwoofer placement", "Placement and seating", "Combined change", "Physical change"]);
const SEATING_KINDS = new Set(["Seating position", "Placement and seating", "Combined change"]);

export const PURSUIT_TUNING_LIMITATION =
  "These settings can only be entered in Advanced Subwoofer Tuning (Bass Response panel, engineering mode). Standard use has no manual control for them.";
export const PURSUIT_NO_MOVEMENT_LIMITATION =
  "The exact movement was not recorded with this option, so it cannot be reproduced from here.";
export const PURSUIT_NO_TUNING_LIMITATION =
  "The individual tuning settings were not recorded with this option, so they cannot be reproduced from here.";
export const PURSUIT_TOGETHER =
  "Make every listed change together: the calculated result applies to the full set only.";
export const PURSUIT_CONFIRM =
  "Then run ADI again to confirm the result for the design as changed.";

function movementStep(option) {
  const kind = option.kindLabel;
  const change = String(option.change || "").trim();
  if (!PLACEMENT_KINDS.has(kind) && !SEATING_KINDS.has(kind)) return null;
  if (!change) return PURSUIT_NO_MOVEMENT_LIMITATION;
  const what = kind === "Seating position" ? "seat position" : kind === "Subwoofer placement" ? "subwoofer position" : "position";
  return `Move the ${what} in the System Designer room plan: ${change.replace(/[.\s]+$/, "")}.`;
}

function tuningSteps(option) {
  const lines = Array.isArray(option.tuningChanges) ? option.tuningChanges : [];
  if (!lines.length) return null;
  return [
    ...lines.map((text) => `Set ${text.replace(/^([^:]+):\s*/, "$1 to ")}.`),
    PURSUIT_TUNING_LIMITATION,
  ];
}

/**
 * @param {object} option  a calculated improvement option
 * @returns {string[]} concise, candidate-specific steps (never empty)
 */
export function buildCalculatedImprovementPursuit(option) {
  if (!option) return [];
  const steps = [];
  const movement = movementStep(option);
  if (movement) steps.push(movement);
  const tuning = tuningSteps(option);
  if (tuning) steps.push(...tuning);
  else if (option.kindLabel === "Electronic tuning" || option.kindLabel === "Combined change") steps.push(PURSUIT_NO_TUNING_LIMITATION);
  if (!steps.length) steps.push("No manual change could be derived for this option.");
  const reproducible = steps.some((s) => s.startsWith("Move") || s.startsWith("Set"));
  if (reproducible) steps.push(PURSUIT_TOGETHER, PURSUIT_CONFIRM);
  return steps;
}