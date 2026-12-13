// stage1PracticalEvidence.js
// ---------------------------------------------------------------------------
// ADI practical placement judgement (adi-practical-1): what the RAW response
// evidence of one Stage 1 arrangement means in practice.
//
// READ-ONLY and PRODUCT-INDEPENDENT. It reads the qualified 20-120 Hz response
// curves the Stage 1 refinement already produced (REW-style, per seat) and the
// room's transition frequency. It runs no simulation, creates no score, changes
// no curve, no qualification result and no RP22 grade.
//
// It separates, using the existing broad-cancellation definition
// (stage1PrimaryNullMarkers: >= 10 dB below the surrounding response and at least
// 10 Hz wide, Artcoustic diagnostic thresholds, not RP22 criteria):
//   * shared depressions     the Primary average, or at least two and at least
//                            half of the Primary seats, are cancelled
//   * seat-dependent         confined to individual Primary seats
//   * opposing requirements  at the problem frequency the seats sit on opposite
//                            sides of the average, so one common correction
//                            cannot serve them all
//   * shared peaks           broad excess shared by the Primary seating
//   * narrow cancellations   present in the raw response, absent from the
//                            1/3-octave response: limited practical influence
// each placed in a region:
//   * foundation             below the crossover floor (and the room's
//                            transition frequency, whichever is lower): the
//                            low-frequency foundation of the system
//   * upper bass             from there to the top of the assessed band: the
//                            potential crossover integration region, where phase,
//                            delay and crossover are known commissioning levers
//
// The 1/3-octave response is used for practical significance: a cancellation
// that survives 1/3-octave smoothing is one the ear and a correction filter see.
// Whether a problem CAN be corrected is never assumed here.
// ---------------------------------------------------------------------------

import {
  buildPrimaryNullMarkers,
  detectBroadCancellations,
  PRIMARY_NULL_DEEP_DB,
} from "./stage1PrimaryNullMarkers";
import { resolveOptimisationTransitionHz } from "../optimisationTransitionAuthority";
import { CROSSOVER_MIN_HZ } from "../crossoverAuthority";

export const PRACTICAL_EVIDENCE_VERSION = "adi-practical-1";

const THIRD_OCTAVE_HALF = 1 / 6;
// Seats on opposite sides of the average by at least this much (each) cannot be
// served by one common correction. Half the deep-cancellation depth, so the two
// seats together span the deep-cancellation depth.
const OPPOSING_SIDE_DB = PRIMARY_NULL_DEEP_DB / 2;

const finite = Number.isFinite;

function smoothThirdOctave(frequencies, values) {
  return values.map((_, i) => {
    const lo = frequencies[i] / 2 ** THIRD_OCTAVE_HALF;
    const hi = frequencies[i] * 2 ** THIRD_OCTAVE_HALF;
    let sum = 0;
    let n = 0;
    for (let k = 0; k < frequencies.length; k += 1) {
      if (frequencies[k] >= lo && frequencies[k] <= hi && finite(values[k])) { sum += values[k]; n += 1; }
    }
    return n ? sum / n : values[i];
  });
}

const toCurve = (frequencies, values) => frequencies.map((frequency, i) => ({ frequency, spl: values[i] }));
const nearestIndex = (frequencies, hz) => frequencies.reduce(
  (best, f, i) => (Math.abs(f - hz) < Math.abs(frequencies[best] - hz) ? i : best), 0);

function groupMarkers(frequencies, avg, seats) {
  return buildPrimaryNullMarkers({
    primaryAverage: toCurve(frequencies, avg),
    seats: seats.map((s) => ({ seatId: s.seatId, priority: "primary", curve: toCurve(frequencies, s.values) })),
  });
}

const deepest = (list) => list.reduce((b, f) => (!b || f.depthDb > b.depthDb ? f : b), null);

/**
 * @param {{ curves: { frequencies: number[], seats: Array<{seatId, priority, spl: number[]}> }, roomDims?: object }} input
 *   `curves` is the finalist's own keyed qualification curves.
 * @returns {null | {
 *   version: string, transitionHz: number, foundationCeilingHz: number, primaryCount: number,
 *   findings: Array<{ hz, depthDb, widthHz, region: "foundation"|"upperBass", scope: "shared"|"seat",
 *     seatCount, opposing: boolean, crossoverRegion: boolean }>,
 *   sharedPeaks: Array<{ hz, heightDb }>, narrowCount: number,
 *   foundationShared: null | { hz, depthDb }, upperBassShared: null | { hz, depthDb }
 * }} null when there is no usable Primary response evidence (it is never estimated).
 */
export function assessPracticalEvidence({ curves, roomDims = null } = {}) {
  const frequencies = curves?.frequencies;
  if (!Array.isArray(frequencies) || frequencies.length < 8 || !Array.isArray(curves?.seats)) return null;
  const primary = curves.seats
    .filter((s) => s?.priority === "primary" && Array.isArray(s.spl) && s.spl.length === frequencies.length
      && s.spl.every(finite))
    .map((s) => ({ seatId: s.seatId, raw: s.spl, values: smoothThirdOctave(frequencies, s.spl) }));
  if (!primary.length) return null;

  const mean = (arrays, i) => arrays.reduce((t, a) => t + a[i], 0) / arrays.length;
  const rawAvg = frequencies.map((_, i) => mean(primary.map((s) => s.raw), i));
  const smoothAvg = frequencies.map((_, i) => mean(primary.map((s) => s.values), i));

  const transitionHz = resolveOptimisationTransitionHz(roomDims);
  const foundationCeilingHz = Math.min(CROSSOVER_MIN_HZ, transitionHz);

  const practical = groupMarkers(frequencies, smoothAvg, primary);
  const rawMarkers = groupMarkers(frequencies, rawAvg, primary.map((s) => ({ seatId: s.seatId, values: s.raw })));

  const findings = practical.map((m) => {
    const at = nearestIndex(frequencies, m.hz);
    const deviations = primary.map((s) => s.values[at] - smoothAvg[at]);
    const opposing = primary.length >= 2
      && Math.max(...deviations) >= OPPOSING_SIDE_DB && Math.min(...deviations) <= -OPPOSING_SIDE_DB;
    return {
      hz: m.hz, depthDb: m.depthDb, widthHz: m.widthHz,
      region: m.hz < foundationCeilingHz ? "foundation" : "upperBass",
      scope: m.scope === "group" ? "shared" : "seat",
      seatCount: m.seatCount,
      opposing,
      crossoverRegion: m.hz >= CROSSOVER_MIN_HZ,
    };
  });

  // Present in the raw response but not at 1/3 octave: narrow, limited influence.
  const narrowCount = rawMarkers.filter((r) => !practical.some(
    (p) => Math.abs(p.hz - r.hz) <= Math.max(p.widthHz, r.widthHz) / 2)).length;

  const sharedPeaks = detectBroadCancellations(toCurve(frequencies, smoothAvg.map((v) => -v)))
    .map((p) => ({ hz: p.centreHz, heightDb: p.depthDb }));

  const sharedIn = (region) => {
    const d = deepest(findings.filter((f) => f.region === region && f.scope === "shared"));
    return d ? { hz: d.hz, depthDb: d.depthDb } : null;
  };

  return {
    version: PRACTICAL_EVIDENCE_VERSION,
    transitionHz, foundationCeilingHz, primaryCount: primary.length,
    findings, sharedPeaks, narrowCount,
    foundationShared: sharedIn("foundation"),
    upperBassShared: sharedIn("upperBass"),
  };
}