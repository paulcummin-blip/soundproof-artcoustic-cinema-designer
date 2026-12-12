// stage1SeatAssessment.js
// ---------------------------------------------------------------------------
// Seat-by-seat reading of a Stage 1 arrangement's own qualification evidence.
//
// DISPLAY ONLY. Each seat is judged on its OWN full-precision P20 deviation from
// the RSP (the value the group worst-case is taken from), against the same
// Artcoustic PROVISIONAL limit the qualification uses, Primary and Secondary
// alike. The group verdict is never copied onto a seat, and a seat with no
// result of its own is left unmarked. This is a provisional Stage 1 assessment
// of the model-independent placement, never an RP22 grade; the RSP is judged
// separately (P19) and is not an occupied seat.
//
// Consistency with the verdict: the qualification fails a group when its worst
// seat is above the limit, so a group fails exactly when one of its seats is
// marked below target here.
// ---------------------------------------------------------------------------

import { PROVISIONAL_P20_LIMIT_DB } from "../stage1/stage1AcousticQualification";

export const SEAT_STATE = Object.freeze({ MEETS: "meets", BELOW: "below" });

const finite = (v) => v !== null && v !== "" && v !== undefined && Number.isFinite(Number(v));

/**
 * @param {object|null} option Stage 1 option (carries its keyed verdict evidence)
 * @returns {Map<string,{state:string, deviationDb:number, limitDb:number, priority:string}>}
 *   keyed by seat id; seats without evidence are absent.
 */
export function buildSeatAssessment(option) {
  const evidence = option?.ready === false ? null : option?.recommendation?.evidence;
  const results = Array.isArray(evidence?.seatResults) ? evidence.seatResults : [];
  const limitDb = finite(evidence?.limit) ? Number(evidence.limit) : PROVISIONAL_P20_LIMIT_DB;
  const map = new Map();
  for (const result of results) {
    if (!result?.seatId || !finite(result.deviationDb)) continue;
    const deviationDb = Number(result.deviationDb);
    map.set(String(result.seatId), {
      state: deviationDb > limitDb ? SEAT_STATE.BELOW : SEAT_STATE.MEETS,
      deviationDb,
      limitDb,
      priority: result.priority === "secondary" ? "secondary" : "primary",
    });
  }
  return map;
}

/** True when at least one option marks at least one seat (drives the legend). */
export function anySeatAssessed(options) {
  return (Array.isArray(options) ? options : []).some((o) => o && buildSeatAssessment(o).size > 0);
}

/** Hover text for one seat. Provisional; never an RP22 statement. */
export function seatAssessmentTitle(label, assessment) {
  if (!assessment) return label;
  const kind = assessment.priority === "primary" ? "Primary" : "Secondary";
  const db = Math.round(assessment.deviationDb);
  return assessment.state === SEAT_STATE.MEETS
    ? `${label} (${kind}): within the provisional target, ±${db} dB from the RSP`
    : `${label} (${kind}): below the provisional target, ±${db} dB from the RSP`;
}