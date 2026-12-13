// absorptionAdvice.js
// ---------------------------------------------------------------------------
// ADI automatic absorption optimisation — pure decision logic.
//
// Absorption is one more engineering lever of the single ADI optimisation. It
// asks one practical question: would additional low-frequency absorption on a
// room surface worthwhile improve the bass the Primary listeners hear?
//
// It reuses, unchanged:
//   - the existing product-independent room-transfer simulation (the caller
//     supplies `evaluate`, which runs computeNormalizedRoomTransfer),
//   - the Stage 1 screening metrics (screenCandidate) and broad-cancellation
//     detector (detectFrequencyDefinedDepressions),
//   - the Stage 1 practical thresholds: a meaningful improvement is 2 dB, and no
//     Primary measure may deteriorate by 1 dB (EP-03 / EP-08).
//
// What it is NOT: it never changes the room's absorption coefficients, never
// enters a fingerprint, never changes a saved result and never changes a formal
// RP22 grade. The output is a hypothetical, advisory statement only. Provisional
// Artcoustic engineering advice, never an RP22 requirement.
//
// Bounded search (staged, greedy, cumulative):
//   1. front wall, then rear wall — always;
//   2. side walls (as a pair), ceiling, floor — only when a broad Primary
//      cancellation of at least the Stage 1 broad-depression depth remains.
// Each stage tries only the grid levels (0.20 to 0.50, step 0.10) ABOVE the
// current coefficient (the advice is for additional absorption), keeps the best
// one that earns its place, and the next stage builds on it.
// ---------------------------------------------------------------------------

import { screenCandidate } from "@/components/room/bass/stage1/stage1Screening";
import { detectFrequencyDefinedDepressions } from "@/components/room/bass/stage1/stage1NullDetector";
import { STAGE1_NULL_RULE } from "@/components/room/bass/stage1/stage1Constants";
import { resolveSeatPriority, PRIMARY } from "@/components/utils/seatPriorityAuthority";
import {
  MEANINGFUL_IMPROVEMENT_DB, PRIMARY_DETERIORATION_LIMIT_DB,
} from "@/components/room/bass/bda/stage1SimplerLayoutPreference";

export const ABSORPTION_ADVICE_VERSION = "adi-absorption-1";
export const ABSORPTION_LEVELS = Object.freeze([0.2, 0.3, 0.4, 0.5]);
export const ABSORPTION_POINTS_PER_OCTAVE = 8;
// Levels whose gain differs by less than this are equivalent: prefer the lower one.
export const ABSORPTION_TIE_DB = 0.25;
export const DEFAULT_ABSORPTION = Object.freeze({ front: 0.3, back: 0.3, left: 0.3, right: 0.3, ceiling: 0.3, floor: 0.3 });

export const CORE_STAGES = Object.freeze([
  { id: "front", keys: ["front"], label: "front wall" },
  { id: "rear", keys: ["back"], label: "rear wall" },
]);
export const EXTENDED_STAGES = Object.freeze([
  { id: "sides", keys: ["left", "right"], label: "side walls" },
  { id: "ceiling", keys: ["ceiling"], label: "ceiling" },
  { id: "floor", keys: ["floor"], label: "floor" },
]);

const finite = (v) => Number.isFinite(v);

/** The grid levels strictly above every current coefficient of the stage's surfaces. */
export function candidateLevels(currentValues) {
  const current = Math.max(...currentValues.map((v) => (finite(v) ? v : DEFAULT_ABSORPTION.front)));
  return ABSORPTION_LEVELS.filter((level) => level > current + 1e-9);
}

/**
 * Primary-listener measures of one simulated response (all in dB, smaller is better).
 *   responseDb      Primary response quality: variation of each Primary seat about its own mean
 *   cancellationDb  deepest BROAD cancellation (Stage 1 frequency-defined rule) at any Primary seat
 *   consistencyDb   worst spread between Primary seats
 * The RSP is deliberately not a measure: an RSP gain alone never earns advice.
 */
export function measureAbsorptionResponse(transfer, seatingPositions, sources = []) {
  if (!transfer || transfer.status !== "complete") return null;
  const screening = screenCandidate({
    transferResult: transfer, seatingPositions, candidate: { familyId: "absorption-advice", sources },
  });
  const priority = new Map((seatingPositions || []).map((seat) => [String(seat?.id || ""), resolveSeatPriority(seat)]));
  let cancellationDb = 0;
  for (const seat of transfer.seatCurves || []) {
    if ((priority.get(String(seat.originalSeatId || "")) || PRIMARY) !== PRIMARY) continue;
    for (const depression of detectFrequencyDefinedDepressions(seat.responseData)) {
      cancellationDb = Math.max(cancellationDb, depression.depthDb);
    }
  }
  return {
    responseDb: -screening.primaryResponseSmoothness,
    cancellationDb,
    consistencyDb: screening.worstPrimarySpatialVariation,
    primarySeatCount: screening.primarySeatCount,
  };
}

/** Does `candidate` earn its place over `current`? Gains are positive when better. */
export function judgeAbsorptionStep(current, candidate) {
  const gains = {
    response: current.responseDb - candidate.responseDb,
    cancellation: current.cancellationDb - candidate.cancellationDb,
    consistency: current.consistencyDb - candidate.consistencyDb,
  };
  const values = Object.values(gains);
  if (!values.every(finite)) return { worthwhile: false, score: 0, gains };
  const harmed = values.some((g) => g <= -PRIMARY_DETERIORATION_LIMIT_DB);
  const score = Math.max(...values);
  return { worthwhile: !harmed && score >= MEANINGFUL_IMPROVEMENT_DB, score, gains };
}

/** "front wall", "front wall and rear wall", "front wall, rear wall and ceiling". */
export function buildAbsorptionAdviceMessage(labels) {
  const list = labels.length <= 1
    ? labels.join("")
    : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
  return `ADI suggests additional low-frequency absorption on the ${list} to improve bass performance.`;
}

/**
 * Run the bounded staged search.
 *
 * @param {object} p
 * @param {object} p.baselineAbsorption  the CURRENT room coefficients (read-only)
 * @param {(absorption:object)=>object|Promise<object>} p.evaluate  runs the existing simulation
 * @param {Array}  p.seatingPositions
 * @param {Array}  [p.sources]
 * @param {()=>boolean} [p.isCancelled]
 * @param {()=>number} [p.now]
 * @returns {Promise<{advice:null|{version:string,message:string,surfaces:string[]}, accepted:Array,
 *   evaluations:number, elapsedMs:number, baseline:object|null, final:object|null}>}
 */
export async function runAbsorptionAdvice({
  baselineAbsorption, evaluate, seatingPositions, sources = [], isCancelled = () => false,
  now = () => Date.now(),
}) {
  const started = now();
  let evaluations = 0;
  const measure = async (absorption) => {
    if (isCancelled()) return null;
    const transfer = await evaluate(absorption);
    evaluations += 1;
    return measureAbsorptionResponse(transfer, seatingPositions, sources);
  };
  const outcome = (extra) => ({ advice: null, accepted: [], baseline: null, final: null, ...extra, evaluations, elapsedMs: now() - started });

  let state = { ...DEFAULT_ABSORPTION, ...(baselineAbsorption || {}) };
  const baseline = await measure(state);
  if (!baseline || !(baseline.primarySeatCount > 0)) return outcome({ baseline });

  let current = baseline;
  const accepted = [];
  const runStage = async (stage) => {
    let pick = null;
    for (const level of candidateLevels(stage.keys.map((key) => state[key]))) {
      const absorption = { ...state };
      stage.keys.forEach((key) => { absorption[key] = level; });
      const measured = await measure(absorption);
      if (!measured) continue;
      const verdict = judgeAbsorptionStep(current, measured);
      if (verdict.worthwhile && (!pick || verdict.score > pick.score + ABSORPTION_TIE_DB)) {
        pick = { level, absorption, measured, ...verdict };
      }
    }
    if (pick) {
      state = pick.absorption;
      current = pick.measured;
      accepted.push({ stage: stage.id, label: stage.label, level: pick.level, gains: pick.gains });
    }
  };

  for (const stage of CORE_STAGES) await runStage(stage);
  // Further surfaces only where a broad Primary cancellation still remains.
  if (!isCancelled() && current.cancellationDb >= STAGE1_NULL_RULE.broadDepthDb) {
    for (const stage of EXTENDED_STAGES) await runStage(stage);
  }
  if (isCancelled()) return outcome({ baseline, final: current });

  const advice = accepted.length
    ? {
      version: ABSORPTION_ADVICE_VERSION,
      surfaces: accepted.map((a) => a.stage),
      message: buildAbsorptionAdviceMessage(accepted.map((a) => a.label)),
    }
    : null;
  return outcome({ advice, accepted, baseline, final: current });
}