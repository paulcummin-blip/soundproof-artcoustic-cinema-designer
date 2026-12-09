// optimiserRoomGuidance.js
// ---------------------------------------------------------------------------
// ROOM-SPECIFIC GUIDANCE for a run that leaves an acoustic limitation.
//
// Presentation only. It reads the evidence the run already recorded (the current
// design's per-seat P20 results, the calculated improvement options and which
// levers were tested) and states, in two or three short sentences:
//   1. which seats are limited and at what frequency;
//   2. what the run established about the levers it searched;
//   3. the directions that remain.
//
// It calculates nothing, adds no threshold and recommends no quantity, product
// or price: subwoofer quantity is a decision for the dealer, not an acoustic
// recommendation. The 6 dB seat limit is the existing Artcoustic provisional
// criterion, never an RP22 grade.
// ---------------------------------------------------------------------------

import { PROVISIONAL_P20_LIMIT_DB } from "../stage1/stage1AcousticQualification.js";
import { OPTIMISER_RUN_FAMILY } from "./optimiserRunFamilies.js";
import { frequencyText } from "./optimiserWholeNumberDb.js";

/** Seats whose limiting frequencies lie within this span read as one region. */
const SAME_REGION_SPAN_HZ = 10;

const finite = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** The seats still beyond the seat limit: after the best option, else today. */
function limitedSeats(evidence, bestOption) {
  if (bestOption) {
    return (bestOption.qualification?.seatsBeyondLimit || []).map((s) => ({
      seatId: s.seatId, isPrimary: s.isPrimary === true, hz: finite(s.afterHz),
    }));
  }
  return (Array.isArray(evidence?.baselineSeats) ? evidence.baselineSeats : [])
    .filter((s) => finite(s.deviationDb) != null && s.deviationDb > PROVISIONAL_P20_LIMIT_DB)
    .map((s) => ({ seatId: s.seatId, isPrimary: s.isPrimary === true, hz: finite(s.worstFrequencyHz) }));
}

function seatList(seats) {
  const ids = seats.map((s) => s.seatId).filter((id) => id != null && id !== "");
  if (!ids.length) return `${seats.length} seat${seats.length === 1 ? "" : "s"}`;
  const shown = ids.slice(0, 4).join(", ");
  return ids.length > 4 ? `${shown} and ${ids.length - 4} more` : shown;
}

function regionText(seats) {
  const hz = seats.map((s) => s.hz).filter((v) => v != null && v >= 1);
  if (!hz.length) return "";
  const span = Math.max(...hz) - Math.min(...hz);
  const lead = frequencyText(Math.min(...hz));
  if (span <= SAME_REGION_SPAN_HZ) return ` The limit is concentrated around ${lead}, which may indicate a room-mode effect. This is a suggestion from the predicted response, not a confirmed diagnosis.`;
  return ` The limits fall between ${lead} and ${frequencyText(Math.max(...hz))}.`;
}

function leverSentence(evidence, bestOption) {
  const families = Array.isArray(evidence?.families) ? evidence.families : [];
  const placementTested = families.some((f) => f.family === OPTIMISER_RUN_FAMILY.PLACEMENT && f.tested === true);
  if (bestOption && !bestOption.physical) {
    return "Electronic tuning has improved this as far as it safely can. The remaining spread is physical.";
  }
  if (bestOption) return "The calculated improvement helps but does not remove the limitation.";
  if (placementTested) return "Tuning and subwoofer placement were searched without finding a safe gain.";
  return "No safe change in the levers searched improves this design.";
}

/**
 * @param {object|null} evidence  the run evidence (buildOptimiserRunEvidence)
 * @returns {string[]} up to three concise sentences; empty when no seat is limited
 */
export function buildOptimiserRoomGuidance(evidence) {
  if (!evidence || evidence.actionablePlanProduced === true) return [];
  if (evidence.outcome === "evaluation_incomplete" || evidence.baselineValidation?.valid === false) return [];
  const options = Array.isArray(evidence.calculatedImprovementOptions) ? evidence.calculatedImprovementOptions : [];
  const bestOption = options[0] || null;
  const seats = limitedSeats(evidence, bestOption);
  if (!seats.length) return [];

  const primary = seats.filter((s) => s.isPrimary);
  const scope = primary.length ? "Primary seat" : "seat";
  const named = primary.length ? primary : seats;
  const lead = `${scope}${named.length === 1 ? "" : "s"} ${seatList(named)} ${bestOption ? "would remain" : "remain"} beyond ±${PROVISIONAL_P20_LIMIT_DB} dB of the RSP (Artcoustic provisional limit, not an RP22 grade).${regionText(seats)}`;
  const direction = "Directions that may help: a different subwoofer arrangement (the layout search compares arrangements on acoustic evidence alone), adjusting the affected seat positions, or room treatment.";
  return [lead, leverSentence(evidence, bestOption), direction];
}