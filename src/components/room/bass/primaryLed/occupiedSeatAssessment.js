// occupiedSeatAssessment.js
// ---------------------------------------------------------------------------
// Occupied-seat assessment of ONE commissioned confirmation.
//
// Pure. It reads the genuine post-EQ per-seat curves of a combined LCR +
// subwoofer confirmation and reports, for every frozen occupied seat, its
// one-third-octave departure from ONE shared house target. It evaluates no
// acoustics and changes no formal grade: P14/P18/P19/P20 and the per-seat P20
// come, unchanged, from the confirmation's own canonical authority.
//
// Common house target
//   The arithmetic mean, in dB, of the unsmoothed post-EQ PRIMARY responses at
//   each native frequency is anchored with deriveResponseAnchoredTarget
//   (startHz/endHz = the confirmation's assessment band, no LF override); then
//   T(f) = anchor + artcousticHouseCurveOffsetAt(f). The same target serves
//   every Primary and Secondary seat and all three smoothing views. No seat is
//   centred or normalised separately. The RSP has no weight here: it is a
//   separate observation and is not part of the occupied seat set.
//
// Precision
//   The maximum seat error and the ±5 dB decision use unrounded doubles. The
//   auxiliary RMS and between-seat spread use the one-third-octave residuals
//   serialised to 0.001 dB, exactly as in the benchmark.
// ---------------------------------------------------------------------------

import { applyBassSmoothing } from "@/components/room/bass/bassGraphSmoothing";
import { artcousticHouseCurveOffsetAt } from "@/components/utils/artcousticHouseCurve";
import { deriveResponseAnchoredTarget } from "@/components/utils/houseCurveTargetAuthority";
import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import {
  SEAT_SCREEN_LIMIT_DB,
  STATISTICS_GRID_POINTS,
  RESIDUAL_ROUNDING,
} from "./primaryLedConstants";

const SMOOTHING_MODES = ["third", "sixth", "none"];
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);
const roundResidual = (value) => Math.round(RESIDUAL_ROUNDING * value) / RESIDUAL_ROUNDING;

/**
 * Freeze the occupied seats of a run: stable string ids and resolved priority.
 * Legacy seats with no priority resolve to Primary (resolveSeatPriority).
 * @param {Array} seatingPositions
 * @returns {Array<{id:string, priority:"primary"|"secondary"}>}
 */
export function freezeOccupiedSeats(seatingPositions) {
  return (Array.isArray(seatingPositions) ? seatingPositions : []).map((seat) => ({
    id: String(seat?.id || `${seat?.x}-${seat?.y}`),
    priority: resolveSeatPriority(seat),
  }));
}

/** numpy.interp for an increasing abscissa, with endpoint clamping. */
export function interpolateLinear(x, xp, fp) {
  const last = xp.length - 1;
  if (x <= xp[0]) return fp[0];
  if (x >= xp[last]) return fp[last];
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (xp[mid] <= x) low = mid; else high = mid;
  }
  return fp[low] + (fp[high] - fp[low]) * ((x - xp[low]) / (xp[high] - xp[low]));
}

function linspace(start, stop, count) {
  if (count === 1) return [start];
  const step = (stop - start) / (count - 1);
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? stop : start + step * i));
}

/**
 * Worst departure, RMS and between-seat spread of one seat group, all in dB
 * (smaller is better). An absent group is [0,0,0] and never influences ranking.
 * @param {Array} groupSeats seat items carrying `thirdDb` and `thirdCurve`
 * @param {number[]} bandFrequencies native frequencies inside the assessed band
 * @param {number[][]} bandCurves per seat third-octave residuals inside the band
 */
function groupStatistics(groupSeats, bandFrequencies, bandCurves) {
  if (!groupSeats.length) return { worstDb: 0, rmsDb: 0, spreadDb: 0, present: false };
  const native = bandFrequencies.map((frequency) => Math.log2(frequency));
  const grid = linspace(native[0], native[native.length - 1], STATISTICS_GRID_POINTS);
  const matrix = bandCurves.map((curve) => grid.map((point) => interpolateLinear(point, native, curve)));
  let squares = 0;
  matrix.forEach((row) => row.forEach((value) => { squares += value * value; }));
  const rmsDb = Math.sqrt(squares / (matrix.length * grid.length));
  let spreadSquares = 0;
  grid.forEach((_, column) => {
    let low = Infinity;
    let high = -Infinity;
    matrix.forEach((row) => { low = Math.min(low, row[column]); high = Math.max(high, row[column]); });
    spreadSquares += (high - low) ** 2;
  });
  const worstDb = Math.max(...groupSeats.map((seat) => Math.abs(seat.thirdDb)));
  return { worstDb, rmsDb, spreadDb: Math.sqrt(spreadSquares / grid.length), present: true };
}

function unassessable(reason) {
  return { eligible: false, reason };
}

/**
 * Assess every occupied seat of one confirmation.
 *
 * @param {object} p
 * @param {object} p.confirmation  result of evaluateStage2ConfirmationWithTuning
 * @param {Array<{id:string, priority:string}>} p.seats frozen occupied seats
 * @returns {object} { eligible:false, reason } or the assessment
 */
export function assessOccupiedSeats({ confirmation, seats, includeCurves = false }) {
  const conf = confirmation;
  if (!conf) return unassessable("confirmation-unavailable");
  if (conf.physicalRejection || conf.terminal === true) return unassessable("physical-rejection");
  if (conf.physicalValidation?.passed === false) return unassessable("physical-validation-failed");
  if (conf.requestedP14Pass !== true) return unassessable("requested-p14-not-achieved");

  const levels = [conf.p14AchievedLevel, conf.p18AchievedLevel, conf.achievedP19Level, conf.achievedP20Level];
  if (!levels.every((level) => isNumber(level) && level >= 1)) return unassessable("formal-levels-incomplete");

  const lo = conf.assessmentStartHz;
  const hi = conf.assessmentEndHz;
  if (!isNumber(lo) || !isNumber(hi) || !(hi > lo)) return unassessable("assessment-band-unavailable");

  const frozen = Array.isArray(seats) ? seats : [];
  if (!frozen.length) return unassessable("no-occupied-seats");
  const priorityById = new Map(frozen.map((seat) => [String(seat.id), seat.priority === PRIMARY ? PRIMARY : "secondary"]));
  if (priorityById.size !== frozen.length) return unassessable("duplicate-seat-identity");

  const post = conf.finalOptimisedBassResponse?.postEqPerSeatCurves;
  if (!Array.isArray(post) || post.length !== frozen.length) return unassessable("post-eq-seat-curves-incomplete");
  const rowById = new Map(post.map((row) => [String(row?.seatId), row]));
  if (rowById.size !== frozen.length || !frozen.every((seat) => rowById.has(String(seat.id)))) {
    return unassessable("post-eq-seat-curves-incomplete");
  }

  // Rows in frozen seat order. A common, increasing, positive grid with finite
  // SPL is required across every seat; a missing value is unavailable, never 0.
  const rows = frozen.map((seat) => rowById.get(String(seat.id)));
  const reference = rows[0].responseData;
  if (!Array.isArray(reference) || reference.length < 3) return unassessable("post-eq-seat-curves-incomplete");
  const frequencies = reference.map((point) => point?.frequency);
  if (!frequencies.every((f, i) => isNumber(f) && f > 0 && (i === 0 || f > frequencies[i - 1]))) {
    return unassessable("frequency-grid-invalid");
  }
  for (const row of rows) {
    const data = row.responseData;
    if (!Array.isArray(data) || data.length !== frequencies.length
        || !data.every((point, i) => point?.frequency === frequencies[i] && isNumber(point?.spl))) {
      return unassessable("post-eq-seat-curves-incomplete");
    }
  }

  const keep = [];
  frequencies.forEach((f, i) => { if (f >= lo && f <= hi) keep.push(i); });
  if (!keep.length) return unassessable("assessment-band-unavailable");

  const primaryRows = rows.filter((_, i) => priorityById.get(String(frozen[i].id)) === PRIMARY);
  if (!primaryRows.length) return unassessable("no-primary-seat");
  const mean = frequencies.map((frequency, k) => ({
    frequency,
    spl: primaryRows.reduce((sum, row) => sum + row.responseData[k].spl, 0) / primaryRows.length,
  }));
  const anchorDb = deriveResponseAnchoredTarget({ rawCurve: mean, startHz: lo, endHz: hi });
  if (!isNumber(anchorDb)) return unassessable("target-anchor-unavailable");
  const target = frequencies.map((f) => anchorDb + artcousticHouseCurveOffsetAt(f));

  const perSeatP20 = Array.isArray(conf.perSeatP20) ? conf.perSeatP20 : [];
  const seatItems = [];
  for (let s = 0; s < frozen.length; s += 1) {
    const seatId = String(frozen[s].id);
    const formal = perSeatP20.find((entry) => String(entry?.seatId) === seatId);
    if (!formal || !isNumber(formal.variationDbRaw)) return unassessable("per-seat-p20-incomplete");
    const item = {
      seatId,
      group: priorityById.get(seatId),
      formalP20Db: formal.variationDbRaw,
      formalP20Level: formal.level ?? null,
    };
    for (const mode of SMOOTHING_MODES) {
      const smoothed = applyBassSmoothing(rows[s].responseData, mode);
      const error = smoothed.map((point, k) => point.spl - target[k]);
      if (!keep.every((k) => isNumber(error[k]))) return unassessable("smoothing-support-incomplete");
      // On an exact tie retain the first (lowest-frequency) native sample.
      const worst = keep.reduce((best, k) => (Math.abs(error[k]) > Math.abs(error[best]) ? k : best), keep[0]);
      item[`${mode}Db`] = error[worst];
      item[`${mode}Hz`] = frequencies[worst];
      if (mode === "third") item.thirdCurve = error.map(roundResidual);
    }
    item.outside = Math.abs(item.thirdDb) > SEAT_SCREEN_LIMIT_DB;
    seatItems.push(item);
  }

  const bandFrequencies = keep.map((k) => frequencies[k]);
  const bandCurves = (group) => seatItems.filter((seat) => seat.group === group).map((seat) => keep.map((k) => seat.thirdCurve[k]));
  const primary = groupStatistics(seatItems.filter((seat) => seat.group === PRIMARY), bandFrequencies, bandCurves(PRIMARY));
  const secondary = groupStatistics(seatItems.filter((seat) => seat.group !== PRIMARY), bandFrequencies, bandCurves("secondary"));
  const outsideCount = seatItems.filter((seat) => seat.outside).length;

  // Curves are transported only when asked for (the winning row's display
  // evidence); the decision itself never needs them after the statistics above.
  const seatsOut = seatItems.map((seat) => {
    const { thirdCurve, ...scalars } = seat;
    return includeCurves ? { ...scalars, thirdBandCurve: keep.map((k) => thirdCurve[k]) } : scalars;
  });
  return {
    eligible: true,
    anchorDb,
    assessmentStartHz: lo,
    assessmentEndHz: hi,
    seats: seatsOut,
    primary,
    secondary,
    outsideCount,
    worstDb: Math.max(primary.worstDb, secondary.worstDb),
    levels: { p14: levels[0], p18: levels[1], p19: levels[2], p20: levels[3] },
    ...(includeCurves ? { bandFrequenciesHz: bandFrequencies, targetBandDb: keep.map((k) => target[k]) } : {}),
  };
}

/** The limiting occupied seat (largest one-third-octave departure), for display. */
export function limitingSeat(assessment) {
  if (!assessment?.eligible) return null;
  return assessment.seats.reduce((worst, seat) => (!worst || Math.abs(seat.thirdDb) > Math.abs(worst.thirdDb) ? seat : worst), null);
}

/** Seats outside the ±5 dB screen, worst first, for the customer-facing disclosure. */
export function seatsOutsideScreen(assessment) {
  if (!assessment?.eligible) return [];
  return assessment.seats.filter((seat) => seat.outside)
    .sort((a, b) => Math.abs(b.thirdDb) - Math.abs(a.thirdDb))
    .map((seat) => ({ seatId: seat.seatId, group: seat.group, signedDb: seat.thirdDb, frequencyHz: seat.thirdHz, formalP20Db: seat.formalP20Db, formalP20Level: seat.formalP20Level }));
}