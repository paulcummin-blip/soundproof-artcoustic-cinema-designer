// calculatedImprovementOptions.js
// ---------------------------------------------------------------------------
// CALCULATED IMPROVEMENT OPTIONS — presentation policy, not a new search.
//
// Improvement, qualification and recommendation are three separate questions:
//
//   improvement      does the canonically validated candidate perform better?
//   qualification    does it meet the Artcoustic provisional criteria?
//   recommendation   may ADI offer it for application? (materiality + safety)
//
// A candidate that is engineering-safe and measurably better, but is not offered
// for application (it does not change an RP22 level, or an L1 -> L1 gain is under
// the physical materiality figure), is still useful engineering evidence. This
// module turns such a candidate into a clearly labelled "Calculated improvement"
// option. It is informational only: it is never applied, never ranked into the
// recommendation set, and it changes no threshold, grade or calculation.
//
// SAFETY is not relaxed. A candidate is only an option when, against the
// published baseline:
//   - it was validated, passed output (P14) and hard-safety checks, and does not
//     materially worsen a protected Primary seat (the caller enforces these
//     before offering the candidate here);
//   - it increases no failing seat and creates no new failing seat;
//   - no RP22 level (P19 or P20) drops;
//   - no aggregate P19 / P20 deviation, and no seat's P20 deviation, worsens by
//     more than the canonical 1.0 dB material-damage figure;
//   - and it genuinely improves something at full precision.
//
// Ordering is acoustic only (P20 improvement, then P19). Subwoofer quantity,
// cost and intervention type never enter the order.
//
// Pure: no React, no stores, no calculation.
// ---------------------------------------------------------------------------

import { countFailingSeats, hasNewFailingSeats } from "./zeroFailOptimiser.js";
import { isPhysicalCandidate, PHYSICAL_MATERIAL_DAMAGE_DB } from "./physicalMaterialityGate.js";
import { COMPARISON_TOLERANCE } from "./engineeringRankingConstants.js";
import { PROVISIONAL_P20_LIMIT_DB } from "../stage1/stage1AcousticQualification.js";

/** The most options ever presented: the ones with the largest acoustic gain. */
export const MAX_CALCULATED_IMPROVEMENT_OPTIONS = 3;

export const CALCULATED_IMPROVEMENT_NOT_APPLIED =
  "Shown for information. ADI applies only recommended improvements that pass its application safeguards, and has changed nothing.";

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

function level(value) {
  const n = finite(value);
  if (n != null) return Math.max(0, Math.min(4, n));
  const match = String(value || "").match(/^L([1-4])$/i);
  return match ? Number(match[1]) : null;
}

function seatsOf(result) {
  return Array.isArray(result?.perSeatP20) ? result.perSeatP20 : [];
}

function headline(result) {
  return {
    p19Db: finite(result?.achievedP19VariationDb),
    p19Level: level(result?.achievedP19Level),
    p20Db: finite(result?.achievedP20VariationDb),
    p20Level: level(result?.achievedP20Level),
  };
}

function p14Of(result) {
  const achievedDb = finite(result?.p14AchievedDb);
  const targetDb = finite(result?.p14TargetDb);
  return {
    achievedDb,
    targetDb,
    achievedLevel: level(result?.p14AchievedLevel),
    headroomDb: achievedDb != null && targetDb != null ? achievedDb - targetDb : null,
    // Candidates reaching this module have already passed the output check.
    outputPass: result?.requestedP14Pass === true,
  };
}

/** One line per subwoofer whose tuning differs from the current design. */
function tuningChanges(baseline, result) {
  const before = new Map((baseline?.appliedTuning || []).map((t) => [String(t.sourceId), t]));
  const lines = [];
  for (const t of result?.appliedTuning || []) {
    const was = before.get(String(t.sourceId));
    if (!was) continue;
    const parts = [];
    const delta = (a, b) => (finite(a) ?? 0) - (finite(b) ?? 0);
    const delay = delta(t.delayMs, was.delayMs);
    const gain = delta(t.gainDb, was.gainDb);
    if (Math.abs(delay) > 1e-6) parts.push(`delay ${delay > 0 ? "+" : ""}${delay.toFixed(1)} ms`);
    if (Math.abs(gain) > 1e-6) parts.push(`gain ${gain > 0 ? "+" : ""}${gain.toFixed(1)} dB`);
    if ((finite(t.polarity) ?? 0) !== (finite(was.polarity) ?? 0)) parts.push("polarity inverted");
    if (parts.length) lines.push(`${t.sourceId}: ${parts.join(", ")}`);
  }
  return lines;
}

function kindOf(result) {
  if (result?.candidateOrigin === "coordinated" || result?.isCoordinatedCandidate) return "Placement and seating";
  if (result?.candidateOrigin === "combined" || result?.candidateOrigin === "combined-calibration-seating") return "Combined change";
  if (result?.candidateKind === "seating") return "Seating position";
  if (result?.isPositionCandidate) return "Subwoofer placement";
  if (isPhysicalCandidate(result)) return "Physical change";
  return "Electronic tuning";
}

/**
 * Why a safe, better candidate is not a recommended application, in plain words.
 * Reads the rule the materiality gate already applied; it applies no rule itself.
 */
export function describeNotRecommended(physical) {
  return physical
    ? "It does not change an RP22 performance level or clear the physical-change bar, so ADI does not recommend it for application."
    : "It does not clear the electronic improvement bar, so ADI does not recommend it for application.";
}

/**
 * Assess one validated, engineering-safe candidate that was not recommended.
 *
 * @returns {object|null} the option, or null when it is unsafe or not better
 */
export function assessCalculatedImprovement(baseline, result) {
  if (!baseline || !result) return null;

  // ── Safety: nothing is given away to obtain the gain ──
  if (countFailingSeats(result) > countFailingSeats(baseline)) return null;
  if (hasNewFailingSeats(baseline, result)) return null;

  const before = headline(baseline);
  const after = headline(result);
  const levelDropped = (a, b) => a != null && b != null && b < a;
  if (levelDropped(before.p19Level, after.p19Level) || levelDropped(before.p20Level, after.p20Level)) return null;

  const worsened = (a, b) => a != null && b != null && b - a > PHYSICAL_MATERIAL_DAMAGE_DB;
  if (worsened(before.p19Db, after.p19Db) || worsened(before.p20Db, after.p20Db)) return null;

  const beforeSeats = new Map(seatsOf(baseline).map((s) => [String(s.seatId), s]));
  const seats = seatsOf(result).map((seat) => {
    const was = beforeSeats.get(String(seat.seatId));
    const beforeDb = was ? Math.abs(finite(was.variationDbRaw) ?? 0) : null;
    const afterDb = Math.abs(finite(seat.variationDbRaw) ?? 0);
    return {
      seatId: seat.seatId,
      isPrimary: seat.isPrimary === true,
      beforeDb,
      afterDb,
      beforeLevel: was ? level(was.level) : null,
      afterLevel: level(seat.level),
      beforeHz: finite(was?.worstFrequencyHz),
      afterHz: finite(seat.worstFrequencyHz),
    };
  });
  if (seats.some((s) => s.beforeDb != null && s.afterDb - s.beforeDb > PHYSICAL_MATERIAL_DAMAGE_DB)) return null;

  // ── Improvement, at full precision ──
  const p20Gain = before.p20Db != null && after.p20Db != null ? before.p20Db - after.p20Db : null;
  const p19Gain = before.p19Db != null && after.p19Db != null ? before.p19Db - after.p19Db : null;
  const levelGain = (after.p20Level ?? 0) > (before.p20Level ?? 0) || (after.p19Level ?? 0) > (before.p19Level ?? 0);
  const failsReduced = countFailingSeats(result) < countFailingSeats(baseline);
  const improves = (p20Gain != null && p20Gain > COMPARISON_TOLERANCE)
    || (p19Gain != null && p19Gain > COMPARISON_TOLERANCE)
    || levelGain
    || failsReduced;
  if (!improves) return null;

  const physical = isPhysicalCandidate(result);
  const limiting = seats.filter((s) => s.afterDb > PROVISIONAL_P20_LIMIT_DB);
  return {
    candidateId: result.candidateId ?? null,
    kindLabel: kindOf(result),
    physical,
    change: result.movementDescription || null,
    tuningChanges: tuningChanges(baseline, result),
    before,
    after,
    improvement: { p20Db: p20Gain, p19Db: p19Gain },
    seats,
    p14: p14Of(result),
    // Provisional Artcoustic seat limit — never an RP22 criterion.
    qualification: {
      met: limiting.length === 0,
      limitDb: PROVISIONAL_P20_LIMIT_DB,
      seatsBeyondLimit: limiting.map((s) => ({ seatId: s.seatId, isPrimary: s.isPrimary, afterDb: s.afterDb, afterHz: s.afterHz })),
    },
    recommended: false,
    canApply: false,
    notRecommendedReason: describeNotRecommended(physical),
    notAppliedReason: CALCULATED_IMPROVEMENT_NOT_APPLIED,
  };
}

/**
 * Order options acoustically (largest P20 gain, then P19 gain) and keep the best.
 * No quantity, cost or intervention-type preference; an exact tie keeps the
 * input order and never reaches a label.
 */
export function orderCalculatedImprovements(options) {
  const gain = (o, key) => (Number.isFinite(o?.improvement?.[key]) ? o.improvement[key] : -Infinity);
  return (Array.isArray(options) ? options : [])
    .map((option, index) => ({ option, index }))
    .sort((a, b) => (gain(b.option, "p20Db") - gain(a.option, "p20Db"))
      || (gain(b.option, "p19Db") - gain(a.option, "p19Db"))
      || a.index - b.index)
    .map((entry) => entry.option)
    .slice(0, MAX_CALCULATED_IMPROVEMENT_OPTIONS);
}