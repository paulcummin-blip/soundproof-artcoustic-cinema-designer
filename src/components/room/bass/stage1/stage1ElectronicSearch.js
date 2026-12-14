// stage1ElectronicSearch.js
// ---------------------------------------------------------------------------
// Bounded, symmetry-aware electronic search for ONE Stage 1 arrangement.
//
// A subwoofer's transfer to a listener does not depend on any other subwoofer, so
// the response of an arrangement under any relative delay, gain, polarity or
// all-pass phase setting is the complex re-summation of the SAME source transfers
// the Stage 1 evaluation already calculated. No room simulation is repeated here.
//
// What is searched (product independent):
//   * relative delay (front-to-rear alignment is a relative delay between groups)
//   * relative gain (attenuation only after normalisation: nothing is boosted)
//   * polarity
//   * all-pass phase control
// Bounded EQ is not repeated here: the qualification that judges the result already
// applies the one shared, bounded, cut-led correction, and this search scores
// candidates against the same correction.
//
// Symmetry (EP-18): mirror-image sources form ONE group and always share the same
// setting. A symmetric arrangement therefore stays electronically symmetric and
// mirrored listeners keep identical predictions. No setting is searched that would
// separate a mirrored pair.
//
// Integrity (EP-18): every candidate is judged against a FIXED reference, the
// neutral arrangement's own absolute acoustic energy. Qualification anchors its
// target to the response it is given, so a response that merely cancels itself can
// look flat. The fixed-reference energy exposes that: a setting that gives up more
// than MAX_OUTPUT_SACRIFICE_DB of output (overall, or in the lowest octave) is
// rejected, and Primary seating may not be made worse than neutral.
//
// This is an ARTCOUSTIC engineering search. Its limits are provisional engineering
// guards, not RP22 requirements, and no RP22 threshold is changed.
// ---------------------------------------------------------------------------

import { tuningPhaseRadians } from "@/bass/core/subwooferPhaseControl";
import { artcousticHouseCurveOffsetAt } from "@/components/utils/artcousticHouseCurve";
import { MAX_BOOST_DB, MAX_CUT_DB } from "@/components/utils/realisticPostCalibrationPrediction";

export const ELECTRONIC_SEARCH_VERSION = "adi-electronic-search-1";
export const ELECTRONIC_LIMITS = Object.freeze({
  delayMaxMs: 20,
  relativeGainDb: 6,
  maxOutputSacrificeDb: 3,
  primaryToleranceDb: 0.25,
  bandStartHz: 20,
  bandEndHz: 120,
  lowBandEndHz: 40,
});

const SPEED_OF_SOUND_M_S = 343;
const MIRROR_TOLERANCE = 1e-6;
const PHASE_STEPS_DEG = [0, 15, 30, 45, 60, 75, 90];
const FINALIST_COUNT = 3;

/** Mirror-image sources form one group; a source on the centreline is its own group. */
export function symmetryGroups(sources) {
  const used = new Set();
  const groups = [];
  sources.forEach((s, i) => {
    if (used.has(i)) return;
    used.add(i);
    const mate = sources.findIndex((o, j) => j !== i && !used.has(j)
      && Math.abs(o.xNorm + s.xNorm - 1) < MIRROR_TOLERANCE && Math.abs(o.yNorm - s.yNorm) < MIRROR_TOLERANCE);
    if (mate >= 0 && Math.abs(s.xNorm - 0.5) >= MIRROR_TOLERANCE) {
      used.add(mate);
      groups.push([i, mate]);
    } else groups.push([i]);
  });
  return groups;
}

const dbOf = (re, im) => 10 * Math.log10(Math.max(re * re + im * im, 1e-20));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Shift to the gauge the product uses: no negative delay, no boost. */
export function normaliseGroupSettings(params) {
  const minDelay = Math.min(...params.map((p) => p.delayMs));
  const maxGain = Math.max(...params.map((p) => p.gainDb));
  return params.map((p) => ({ ...p, delayMs: p.delayMs - minDelay, gainDb: p.gainDb - maxGain }));
}

/**
 * Pre-sum each group's transfer to every listener over the assessment band, once.
 * @param perSource  [{ [listenerKey]: { freqsHz, complexPressure } }] one per source
 * @param listeners  [{ key, role: "rsp"|"primary"|"secondary" }]
 */
export function buildSearchSpace({ perSource, groups, listeners }) {
  const freqs = perSource[0][listeners[0].key].freqsHz;
  const band = [];
  freqs.forEach((f, k) => { if (f >= ELECTRONIC_LIMITS.bandStartHz - 1e-6 && f <= ELECTRONIC_LIMITS.bandEndHz + 1e-6) band.push(k); });
  const bandFreqs = Float64Array.from(band.map((k) => freqs[k]));
  const Gre = [];
  const Gim = [];
  groups.forEach((members) => {
    Gre.push(listeners.map((l) => Float64Array.from(band.map((k) => members.reduce((a, i) => a + perSource[i][l.key].complexPressure[k].re, 0)))));
    Gim.push(listeners.map((l) => Float64Array.from(band.map((k) => members.reduce((a, i) => a + perSource[i][l.key].complexPressure[k].im, 0)))));
  });
  return {
    nb: band.length, bandFreqs, Gre, Gim, listeners, groups,
    offsets: Float64Array.from(bandFreqs, (f) => artcousticHouseCurveOffsetAt(f)),
    lowCount: bandFreqs.filter((f) => f <= ELECTRONIC_LIMITS.lowBandEndHz).length,
  };
}

const WEIGHT = { rsp: 1, primary: 1, secondary: 0.5 };
// Cost units are dB of deviation. These are tie-breakers toward simple, credible settings.
const SIMPLICITY = Object.freeze({ perMs: 0.03, perDb: 0.05, perDeg: 0.004, polarity: 0.1 });

/** Makes the evaluator: group settings in, comparable metrics out. */
export function makeEvaluator(space) {
  const { nb, bandFreqs, Gre, Gim, listeners, offsets, lowCount } = space;
  const L = listeners.length;
  const sRe = listeners.map(() => new Float64Array(nb));
  const sIm = listeners.map(() => new Float64Array(nb));
  const dB = listeners.map(() => new Float64Array(nb));
  const rc = new Float64Array(nb);
  const rs = new Float64Array(nb);
  const target = new Float64Array(nb);
  const corr = new Float64Array(nb);
  const rspIndex = listeners.findIndex((l) => l.role === "rsp");

  return function evaluate(settings) {
    for (let l = 0; l < L; l += 1) { sRe[l].fill(0); sIm[l].fill(0); }
    settings.forEach((p, g) => {
      const a = Math.pow(10, p.gainDb / 20);
      for (let k = 0; k < nb; k += 1) {
        const th = tuningPhaseRadians(bandFreqs[k], p);
        rc[k] = a * Math.cos(th);
        rs[k] = a * Math.sin(th);
      }
      for (let l = 0; l < L; l += 1) {
        const gr = Gre[g][l]; const gi = Gim[g][l]; const R = sRe[l]; const I = sIm[l];
        for (let k = 0; k < nb; k += 1) { R[k] += gr[k] * rc[k] - gi[k] * rs[k]; I[k] += gr[k] * rs[k] + gi[k] * rc[k]; }
      }
    });
    let energy = 0; let lowEnergy = 0;
    for (let l = 0; l < L; l += 1) {
      for (let k = 0; k < nb; k += 1) {
        const p2 = sRe[l][k] ** 2 + sIm[l][k] ** 2;
        dB[l][k] = 10 * Math.log10(Math.max(p2, 1e-20));
        energy += p2;
        if (k < lowCount) lowEnergy += p2;
      }
    }
    // Response-anchored target and the one cut-led shared correction, from the RSP.
    let anchor = 0;
    for (let k = 0; k < nb; k += 1) anchor += dB[rspIndex][k] - offsets[k];
    anchor /= nb;
    for (let k = 0; k < nb; k += 1) {
      target[k] = anchor + offsets[k];
      corr[k] = clamp(target[k] - dB[rspIndex][k], -MAX_CUT_DB, MAX_BOOST_DB);
    }
    let weighted = 0; let weights = 0; let primaryWorst = 0;
    for (let l = 0; l < L; l += 1) {
      let sq = 0; let max = 0; let diff = 0;
      for (let k = 0; k < nb; k += 1) {
        const e = dB[l][k] + corr[k] - target[k];
        sq += e * e; max = Math.max(max, Math.abs(e));
        const d = dB[l][k] - dB[rspIndex][k]; diff += d * d;
      }
      const j = Math.sqrt(sq / nb) + 0.25 * max + 0.5 * Math.sqrt(diff / nb);
      const w = WEIGHT[listeners[l].role];
      weighted += w * j; weights += w;
      if (listeners[l].role !== "secondary") primaryWorst = Math.max(primaryWorst, max);
    }
    return { cost: weighted / weights, energy, lowEnergy, primaryWorst };
  };
}

/** Scores settings against the fixed neutral reference with the integrity guards. */
export function makeScorer(space, neutralSettings) {
  const evaluate = makeEvaluator(space);
  const reference = evaluate(neutralSettings);
  const limit = ELECTRONIC_LIMITS.maxOutputSacrificeDb;
  const retention = (m) => ({
    bandDb: 10 * Math.log10(Math.max(m.energy, 1e-30) / reference.energy),
    lowBandDb: 10 * Math.log10(Math.max(m.lowEnergy, 1e-30) / Math.max(reference.lowEnergy, 1e-30)),
  });
  const score = (raw) => {
    const settings = normaliseGroupSettings(raw);
    const m = evaluate(settings);
    const r = retention(m);
    let penalty = 0;
    for (const loss of [r.bandDb, r.lowBandDb]) if (loss < -limit) penalty += 5 + 10 * (-limit - loss);
    const excess = m.primaryWorst - (reference.primaryWorst + ELECTRONIC_LIMITS.primaryToleranceDb);
    if (excess > 0) penalty += 2 * excess;
    // A small preference for the simplest setting that achieves the response: large delays,
    // large level offsets and phase rotation are only worth their cost when they earn it.
    const effort = settings.reduce((a, p) => a + SIMPLICITY.perMs * p.delayMs + SIMPLICITY.perDb * Math.abs(p.gainDb)
      + SIMPLICITY.perDeg * p.phaseControlDeg + (p.polarity < 0 ? SIMPLICITY.polarity : 0), 0);
    return { settings, cost: m.cost, score: m.cost + penalty + effort, retention: r, primaryWorst: m.primaryWorst };
  };
  return { score, reference };
}

const NEUTRAL = () => ({ delayMs: 0, gainDb: 0, polarity: 1, phaseControlDeg: 0 });
const distinct = (a, b) => a.some((p, i) => Math.abs(p.delayMs - b[i].delayMs) > 1 || Math.abs(p.gainDb - b[i].gainDb) > 1
  || p.polarity !== b[i].polarity || Math.abs(p.phaseControlDeg - b[i].phaseControlDeg) > 30);

function coarseScan(score, base, g, keep) {
  const lim = ELECTRONIC_LIMITS;
  let best = null;
  for (let d = -lim.delayMaxMs; d <= lim.delayMaxMs; d += 1) {
    for (let gain = -lim.relativeGainDb; gain <= lim.relativeGainDb; gain += 1) {
      for (const polarity of [1, -1]) {
        const trial = base.map((p) => ({ ...p }));
        trial[g] = { ...trial[g], delayMs: d, gainDb: gain, polarity };
        const result = score(trial);
        keep(trial, result);
        if (!best || result.score < best.score) best = { settings: trial, score: result.score };
      }
    }
  }
  return best;
}

function patternSearch(score, start) {
  let best = start.map((p) => ({ ...p }));
  let bestScore = score(best).score;
  for (const [dStep, gStep] of [[1, 1], [0.5, 0.5], [0.25, 0.25], [0.1, 0.25]]) {
    for (let iteration = 0; iteration < 6; iteration += 1) {
      let improved = false;
      for (let g = 1; g < best.length; g += 1) {
        for (const [field, step] of [["delayMs", dStep], ["gainDb", gStep]]) {
          for (const sign of [1, -1]) {
            const trial = best.map((p) => ({ ...p }));
            trial[g][field] += sign * step;
            if (Math.abs(trial[g][field]) > (field === "delayMs" ? ELECTRONIC_LIMITS.delayMaxMs : ELECTRONIC_LIMITS.relativeGainDb)) continue;
            const s = score(trial).score;
            if (s < bestScore - 1e-9) { best = trial; bestScore = s; improved = true; }
          }
        }
      }
      if (!improved) break;
    }
  }
  for (let g = 1; g < best.length; g += 1) {
    for (const phase of PHASE_STEPS_DEG) {
      const trial = best.map((p) => ({ ...p }));
      trial[g].phaseControlDeg = phase;
      const s = score(trial).score;
      if (s < bestScore - 1e-9) { best = trial; bestScore = s; }
    }
  }
  return { settings: best, score: bestScore };
}

/**
 * @param seeds extra starting settings (for example acoustic distance alignment)
 * @returns {{ finalists: Array<{settings, cost, score, retention}>, evaluations: number }}
 */
export function searchElectronicSettings(space, { seeds = [] } = {}) {
  const G = space.groups.length;
  const neutral = Array.from({ length: G }, NEUTRAL);
  const { score: rawScore, reference } = makeScorer(space, neutral);
  let evaluations = 0;
  const score = (settings) => { evaluations += 1; return rawScore(settings); };
  const pool = [];
  const keep = (settings, result) => {
    pool.push({ settings: settings.map((p) => ({ ...p })), score: result.score });
    if (pool.length > 400) { pool.sort((a, b) => a.score - b.score); pool.length = 40; }
  };
  let current = neutral;
  for (let pass = 0; pass < (G === 2 ? 1 : 2); pass += 1) {
    for (let g = 1; g < G; g += 1) {
      const best = coarseScan(score, current, g, keep);
      if (best) current = best.settings;
    }
  }
  pool.sort((a, b) => a.score - b.score);
  const starts = [...pool.slice(0, 12).map((p) => p.settings), ...seeds];
  const refined = [];
  for (const start of starts) {
    const result = patternSearch(score, start);
    refined.push(result);
  }
  refined.sort((a, b) => a.score - b.score);
  const finalists = [];
  for (const r of refined) {
    const settings = normaliseGroupSettings(r.settings);
    if (finalists.every((f) => distinct(f.settings, settings))) {
      const scored = rawScore(settings);
      finalists.push({ settings, cost: scored.cost, score: scored.score, retention: scored.retention });
    }
    if (finalists.length >= FINALIST_COUNT) break;
  }
  return { finalists, evaluations, reference: { energy: reference.energy } };
}

/** Delay that aligns each group's arrival at the RSP with the farthest group. */
export function distanceAlignmentSeed({ groups, sources, roomDims, rsp }) {
  const dist = groups.map((members) => {
    const d = members.map((i) => Math.hypot(sources[i].xNorm * roomDims.widthM - rsp.x, sources[i].yNorm * roomDims.lengthM - rsp.y));
    return d.reduce((a, b) => a + b, 0) / d.length;
  });
  const far = Math.max(...dist);
  const settings = dist.map((d) => ({ ...NEUTRAL(), delayMs: clamp(((far - d) / SPEED_OF_SOUND_M_S) * 1000, 0, ELECTRONIC_LIMITS.delayMaxMs) }));
  return settings.map((p) => ({ ...p, delayMs: p.delayMs - settings[0].delayMs }));
}

export { dbOf };