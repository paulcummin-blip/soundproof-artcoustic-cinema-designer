// stage1RoomGuidance.js
// ---------------------------------------------------------------------------
// ROOM-SPECIFIC GUIDANCE for the Stage 1 challenging-room advisory.
//
// Presentation only. Reads the failures the best available arrangement's
// qualification already recorded (which group failed, by how much, at what
// frequency) and states them plainly. It calculates nothing, changes no
// criterion and never mentions subwoofer quantity as a remedy.
// ---------------------------------------------------------------------------

import { formatDeviationDb } from "./stage1QualificationDisplay";

const SAME_REGION_SPAN_HZ = 10;
const finite = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

const GROUP_TEXT = {
  rsp: "the RSP",
  primary: "a Primary seat",
  secondary: "a Secondary seat",
};

/**
 * @param {object[]} options  the ordered Stage 1 options (with .recommendation)
 * @returns {string[]} concise sentences; empty unless a Best Available card exists
 */
export function buildStage1RoomGuidance(options) {
  const best = (options || []).find((o) => o?.recommendation?.tier === "best_available");
  const failures = best?.recommendation?.evidence?.failures;
  if (!Array.isArray(failures) || failures.length === 0) return [];

  const parts = failures
    .filter((f) => GROUP_TEXT[f.group] && finite(f.valueDb))
    .map((f) => `${GROUP_TEXT[f.group]} (${formatDeviationDb(f.valueDb)}${finite(f.hz) ? ` at ${Math.round(Number(f.hz))} Hz` : ""})`);
  if (!parts.length) return [];

  const lines = [`In this room the limit is set by ${parts.join(", ")}.`];
  const hz = failures.map((f) => Number(f.hz)).filter((v) => Number.isFinite(v) && v >= 1);
  if (hz.length > 1 && Math.max(...hz) - Math.min(...hz) <= SAME_REGION_SPAN_HZ) {
    lines.push(`The failures sit together around ${Math.round(Math.min(...hz))} Hz, which may indicate a room-mode effect rather than the arrangement itself. This is a suggestion from the predicted response, not a confirmed diagnosis.`);
  }
  lines.push("Directions that may help: adjusting the affected seat positions, or treating the room. The arrangements shown have already been compared on acoustic evidence alone.");
  return lines;
}