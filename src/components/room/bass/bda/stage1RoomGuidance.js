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
import { presentationStateOf } from "./stage1PresentationState";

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
  return guidanceFromFailures(best?.recommendation?.evidence?.failures, "the limit is set by");
}

/**
 * Guidance for the Secondary listening area when RSP and Primary seating already
 * meet their criteria and only Secondary seating still requires optimisation.
 * Uses the same room-specific evidence and wording as the guidance above, for the
 * arrangement whose Secondary deviation is smallest (acoustic evidence only).
 * @returns {string[]} empty unless an arrangement is Recommended for primary seating
 *                     and none qualifies across the whole listening area
 */
export function buildSecondaryRoomGuidance(options) {
  const list = (options || []).filter((o) => o?.recommendation);
  if (list.some((o) => presentationStateOf(o) === "recommended")) return [];
  const primary = list.filter((o) => presentationStateOf(o) === "primary");
  if (!primary.length) return [];
  const worst = (o) => Number(o.recommendation.evidence?.p20?.secondary?.worstDb);
  const target = primary.reduce((a, b) => (worst(b) < worst(a) ? b : a));
  return guidanceFromFailures(target.recommendation.evidence.failures, "the remaining limit is set by");
}

function guidanceFromFailures(failures, lead) {
  if (!Array.isArray(failures) || failures.length === 0) return [];

  const parts = failures
    .filter((f) => GROUP_TEXT[f.group] && finite(f.valueDb))
    .map((f) => `${GROUP_TEXT[f.group]} (${formatDeviationDb(f.valueDb)}${finite(f.hz) ? ` at ${Math.round(Number(f.hz))} Hz` : ""})`);
  if (!parts.length) return [];

  const lines = [`In this room ${lead} ${parts.join(", ")}.`];
  const hz = failures.map((f) => Number(f.hz)).filter((v) => Number.isFinite(v) && v >= 1);
  if (hz.length > 1 && Math.max(...hz) - Math.min(...hz) <= SAME_REGION_SPAN_HZ) {
    lines.push(`These results sit together around ${Math.round(Math.min(...hz))} Hz, which may indicate a room-mode effect rather than the arrangement itself. This is a suggestion from the predicted response, not a confirmed diagnosis.`);
  }
  lines.push("Directions that may help: adjusting the affected seat positions, or treating the room. The arrangements shown have already been compared on acoustic evidence alone.");
  return lines;
}