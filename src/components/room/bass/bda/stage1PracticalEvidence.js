// stage1PracticalEvidence.js
// ---------------------------------------------------------------------------
// ADI practical placement judgement (adi-practical-2): what the RAW response
// evidence of one Stage 1 arrangement means in practice.
//
// READ-ONLY and PRODUCT-INDEPENDENT. It reads the qualified 20-120 Hz response
// curves the Stage 1 refinement already produced (REW-style, per seat, plus the
// RSP) and the room's transition frequency. It runs no simulation, creates no
// score, changes no curve, no qualification result and no RP22 grade.
//
// adi-practical-2 reads EVERY occupied seat (Primary and Secondary, each labelled
// with its priority), not the Primary seating alone: an outside rear seat is a
// listening position and its problems are practical problems. Four things are
// measured, each independently of the others:
//
//   1. LOW-FREQUENCY SEATING CONSISTENCY  the seat-to-seat spread (highest minus
//      lowest occupied seat) at every frequency below 80 Hz, as its mean and its
//      worst, on the 1/3-octave response. Recognised on its own: it needs no
//      cancellation to exist.
//   2. SHARED depressions      the depth of the deepest depression of the
//      occupied-seat average (and of the RSP), in the low-frequency foundation and
//      in the upper bass. Any depth is recorded; nothing shallow is hidden.
//   3. SEAT-DEPENDENT depressions  the deepest depression of EACH occupied seat in
//      each region, so a problem confined to some seats (for example the outside
//      rear seats) is recorded with the seats it affects.
//   4. BROAD CANCELLATIONS     the existing Artcoustic diagnostic definition
//      (stage1PrimaryNullMarkers: >= 10 dB below the surrounding response and at
//      least 10 Hz wide; not an RP22 criterion) applied to every occupied seat and
//      the average, with the seats affected, plus shared peaks and narrow
//      cancellations (present in the raw response, absent at 1/3 octave).
//
// Regions:
//   * foundation  below the crossover floor (or the room's transition frequency,
//                 whichever is lower): the low-frequency foundation of the system
//   * upper bass  from there to the top of the assessed band: the potential
//                 crossover integration region, where phase, delay and crossover
//                 are known commissioning levers
//
// The 1/3-octave response is the application's own power-domain smoothing
// (bassGraphSmoothing), the same one the Bass Response graph shows, so the
// evidence agrees with what the designer sees. Whether a problem CAN be corrected
// is never assumed here.
// ---------------------------------------------------------------------------

import {
  detectBroadCancellations,
  measureDepressionDepths,
  PRIMARY_NULL_DEEP_DB,
} from "./stage1PrimaryNullMarkers";
import { applyBassSmoothing } from "../bassGraphSmoothing";
import { resolveOptimisationTransitionHz } from "../optimisationTransitionAuthority";
import { CROSSOVER_MIN_HZ } from "../crossoverAuthority";

export const PRACTICAL_EVIDENCE_VERSION = "adi-practical-2";

// Seating consistency is read over the foundation band the Stage 1 screening
// already assesses (20-80 Hz).
export const CONSISTENCY_BAND_HZ = Object.freeze({ startHz: 20, endHz: 80 });

const finite = Number.isFinite;
const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;

const toCurve = (frequencies, values) => frequencies.map((frequency, i) => ({ frequency, spl: values[i] }));
const third = (frequencies, values) => applyBassSmoothing(toCurve(frequencies, values), "third").map((p) => p.spl);

/** Seat-to-seat spread (max - min across `seats`) at each frequency inside the band. */
function spreadStats(frequencies, seats) {
  if (seats.length < 2) return null;
  const at = [];
  frequencies.forEach((hz, i) => {
    if (hz < CONSISTENCY_BAND_HZ.startHz || hz > CONSISTENCY_BAND_HZ.endHz) return;
    const v = seats.map((s) => s.values[i]);
    at.push({ hz, db: Math.max(...v) - Math.min(...v) });
  });
  if (!at.length) return null;
  const worst = at.reduce((b, p) => (p.db > b.db ? p : b));
  return { meanDb: mean(at.map((p) => p.db)), maxDb: worst.db, maxHz: worst.hz };
}

/** The deepest depression of one curve inside [loHz, hiHz): { hz, depthDb, startHz, endHz } | null. The span is where the depth is at least half of the deepest. */
function deepestIn(depths, loHz, hiHz) {
  // A depression belongs to the region its own centre (the local maximum of the depth) lies in:
  // the shoulder of one centred in the next region is never counted twice.
  const isCentre = (p, i) => (i === 0 || p.depthDb >= depths[i - 1].depthDb)
    && (i === depths.length - 1 || p.depthDb >= depths[i + 1].depthDb);
  const inside = depths.filter((p, i) => p.frequency >= loHz && p.frequency < hiHz && isCentre(p, i));
  const deepest = inside.reduce((b, p) => (!b || p.depthDb > b.depthDb ? p : b), null);
  if (!deepest || deepest.depthDb <= 0) return null;
  const half = deepest.depthDb / 2;
  const idx = depths.indexOf(deepest);
  let a = idx;
  let b = idx;
  while (a > 0 && depths[a - 1].depthDb >= half) a -= 1;
  while (b < depths.length - 1 && depths[b + 1].depthDb >= half) b += 1;
  return { hz: deepest.frequency, depthDb: deepest.depthDb, startHz: depths[a].frequency, endHz: depths[b].frequency };
}

const regionsOf = (curve, ceilingHz, topHz) => {
  const depths = measureDepressionDepths(curve);
  return { foundation: deepestIn(depths, 0, ceilingHz), upperBass: deepestIn(depths, ceilingHz, topHz) };
};

/** Existing broad-cancellation definition on every occupied seat and the average, clustered by frequency. */
function broadFindings(frequencies, average, seats, ceilingHz) {
  const events = [];
  detectBroadCancellations(toCurve(frequencies, average)).forEach((d) => events.push({ ...d, avg: true }));
  seats.forEach((s) => detectBroadCancellations(toCurve(frequencies, s.values))
    .forEach((d) => events.push({ ...d, avg: false, seatId: s.seatId, priority: s.priority })));
  events.sort((a, b) => a.startHz - b.startHz);
  const clusters = [];
  for (const e of events) {
    const last = clusters[clusters.length - 1];
    if (last && e.startHz <= last.endHz) { last.events.push(e); last.endHz = Math.max(last.endHz, e.endHz); }
    else clusters.push({ endHz: e.endHz, events: [e] });
  }
  return clusters.map(({ events: list }) => {
    const lead = list.reduce((b, e) => (e.depthDb > b.depthDb ? e : b));
    const affected = list.filter((e) => !e.avg);
    const seatIds = [...new Set(affected.map((e) => e.seatId))];
    const priorities = [...new Set(affected.map((e) => e.priority))];
    const shared = list.some((e) => e.avg) || (seatIds.length >= 2 && seatIds.length * 2 >= seats.length);
    return {
      hz: lead.centreHz, depthDb: lead.depthDb, widthHz: lead.widthHz,
      startHz: Math.min(...list.map((e) => e.startHz)), endHz: Math.max(...list.map((e) => e.endHz)),
      region: lead.centreHz < ceilingHz ? "foundation" : "upperBass",
      scope: shared ? "shared" : "seat",
      seatIds, priorities, seatCount: seatIds.length,
      crossoverRegion: lead.centreHz >= CROSSOVER_MIN_HZ,
    };
  }).sort((a, b) => a.hz - b.hz);
}

/**
 * @param {{ curves: { frequencies: number[], rsp?: number[]|null, seats: Array<{seatId, priority, spl: number[]}> }, roomDims?: object }} input
 *   `curves` is the finalist's own keyed qualification curves.
 * @returns {null | {
 *   version: string, transitionHz: number, foundationCeilingHz: number, occupiedCount: number, primaryCount: number,
 *   consistency: { band, occupied: {meanDb,maxDb,maxHz}|null, primary: {meanDb,maxDb,maxHz}|null },
 *   foundationShared: null|{hz,depthDb,startHz,endHz}, upperBassShared: null|{hz,depthDb,startHz,endHz},
 *   rsp: null|{ foundation, upperBass },
 *   seats: Array<{ seatId, priority, foundation, upperBass }>,
 *   findings: Array<{ hz, depthDb, widthHz, startHz, endHz, region, scope: "shared"|"seat", seatIds, priorities, seatCount, crossoverRegion }>,
 *   sharedPeaks: Array<{ hz, heightDb }>, narrowCount: number
 * }} null when there is no usable seat response evidence (it is never estimated).
 */
export function assessPracticalEvidence({ curves, roomDims = null } = {}) {
  const frequencies = curves?.frequencies;
  if (!Array.isArray(frequencies) || frequencies.length < 8 || !Array.isArray(curves?.seats)) return null;
  const seats = curves.seats
    .filter((s) => Array.isArray(s?.spl) && s.spl.length === frequencies.length && s.spl.every(finite))
    .map((s) => ({ seatId: s.seatId, priority: s.priority === "primary" ? "primary" : "secondary", raw: s.spl, values: third(frequencies, s.spl) }));
  if (!seats.length) return null;

  const average = frequencies.map((_, i) => mean(seats.map((s) => s.values[i])));
  const rawAverage = frequencies.map((_, i) => mean(seats.map((s) => s.raw[i])));
  const topHz = frequencies[frequencies.length - 1] + 1e-6;
  const transitionHz = resolveOptimisationTransitionHz(roomDims);
  const foundationCeilingHz = Math.min(CROSSOVER_MIN_HZ, transitionHz);

  const primary = seats.filter((s) => s.priority === "primary");
  const shared = regionsOf(toCurve(frequencies, average), foundationCeilingHz, topHz);
  const rspValid = Array.isArray(curves.rsp) && curves.rsp.length === frequencies.length && curves.rsp.every(finite);

  const findings = broadFindings(frequencies, average, seats, foundationCeilingHz);
  // Present in the raw response but not at 1/3 octave: narrow, limited influence.
  const rawFindings = broadFindings(frequencies, rawAverage, seats.map((s) => ({ ...s, values: s.raw })), foundationCeilingHz);
  const narrowCount = rawFindings.filter((r) => !findings.some(
    (p) => Math.abs(p.hz - r.hz) <= Math.max(p.widthHz, r.widthHz) / 2)).length;

  const sharedPeaks = detectBroadCancellations(toCurve(frequencies, average.map((v) => -v)))
    .map((p) => ({ hz: p.centreHz, heightDb: p.depthDb }));

  return {
    version: PRACTICAL_EVIDENCE_VERSION,
    transitionHz, foundationCeilingHz, occupiedCount: seats.length, primaryCount: primary.length,
    consistency: {
      band: CONSISTENCY_BAND_HZ,
      occupied: spreadStats(frequencies, seats),
      primary: spreadStats(frequencies, primary),
    },
    foundationShared: shared.foundation,
    upperBassShared: shared.upperBass,
    rsp: rspValid ? regionsOf(toCurve(frequencies, third(frequencies, curves.rsp)), foundationCeilingHz, topHz) : null,
    seats: seats.map((s) => ({ seatId: s.seatId, priority: s.priority, ...regionsOf(toCurve(frequencies, s.values), foundationCeilingHz, topHz) })),
    findings, sharedPeaks, narrowCount,
    deepCancellationDb: PRIMARY_NULL_DEEP_DB,
  };
}