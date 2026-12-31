// stage1AdaptiveSearch.js
// ---------------------------------------------------------------------------
// ADI adaptive placement search (ADI Engineering Principle: effort follows
// acoustic difficulty).
//
// The existing coarse, fine and refinement search is the dependable baseline and
// always runs unchanged. AFTER it, the acoustic evidence it produced decides
// whether a small, bounded additional search is worthwhile. That evidence is the
// refined, qualified response of the best practical arrangements:
//
//   no arrangement meets the provisional criteria .......... strong need
//   best arrangement leaves little seat-consistency margin ... moderate need
//   best arrangement has a broad Primary-seat cancellation ... moderate need
//   promising arrangements differ substantially ............. moderate need
//   otherwise ............................................... no additional search
//
// The additional search explores wall positions NEXT TO the best arrangements
// (single-source and mirrored-pair moves along the wall), screens them at the
// discovery resolution, and refines only those that rank among the promising.
// Room size is never a trigger; neither is subwoofer quantity.
//
// This module changes no acoustic calculation, scoring weight, qualification
// criterion or RP22 grade. Its trigger levels are ADAPTIVE-SEARCH EFFORT
// triggers only: they are not qualification criteria and not RP22 requirements.
// Every candidate it proposes passes the same duplicate, physical-feasibility
// and A-prohibition checks as every other Stage 1 candidate.
// ---------------------------------------------------------------------------

import { filterAProhibited } from "./stage1GeometryValidator";
import { buildPhysicalArrangementFingerprint } from "./stage1PhysicalArrangementFingerprint";
import { stage1CandidateFeasibility } from "./stage1PhysicalFeasibility";
import {
  RECOMMENDATION_STATUS,
  PROVISIONAL_P20_LIMIT_DB,
  bestAvailableScore,
  compareBestAvailable,
} from "./stage1AcousticQualification";

export const STAGE1_ADAPTIVE_SEARCH_VERSION = "adaptive-1";

export const ADAPTIVE_LEVEL = Object.freeze({ NONE: 0, MODERATE: 1, STRONG: 2 });

// Effort triggers (not qualification criteria, not RP22).
export const ADAPTIVE_TRIGGERS = Object.freeze({
  // The best arrangement uses more than this share of the provisional seat limit.
  marginalShareOfLimit: 0.75,
  // The best and third-best promising arrangements differ by more than this (dB).
  candidateSpreadDb: 3,
  // A refined arrangement counts as a meaningful gain over the baseline's best
  // when it lowers a response deviation by at least this much (dB). It decides
  // whether to keep exploring; it never decides a recommendation.
  meaningfulGainDb: 0.25,
});

// Hard bounds on the additional search, per level. The search proceeds in waves of
// increasing distance from the promising arrangements; a later wave runs only when
// the previous one found an arrangement that outranks the best seed, so the search
// stops as soon as further exploration is unlikely to help.
//
// Steps are offsets from a promising arrangement. The baseline already covers a
// 0.05 grid (and a 0.01 refinement around its best parameter), so many of these
// positions are duplicates and are dropped before the budget is applied: the
// budget is spent only on locations the baseline did not evaluate.
export const ADAPTIVE_BUDGETS = Object.freeze({
  [ADAPTIVE_LEVEL.MODERATE]: {
    seeds: 2,
    refineSlots: 3,
    refinePerWave: 3,
    waves: [{ stepsNorm: [0.025, 0.05], maxCandidates: 16 }],
  },
  [ADAPTIVE_LEVEL.STRONG]: {
    seeds: 4,
    refineSlots: 6,
    refinePerWave: 3,
    waves: [
      { stepsNorm: [0.025, 0.05], maxCandidates: 20 },
      { stepsNorm: [0.075, 0.10], maxCandidates: 20 },
    ],
  },
});

// Reachable wall positions (normalised), matching the existing search's reach.
const FRONT_REAR_RANGE = Object.freeze({ min: 0.05, max: 0.95 });
const SIDE_RANGE = Object.freeze({ min: 0.15, max: 0.85 });

const r3 = (v) => Math.round(v * 1000) / 1000;
const finite = (v) => v !== null && v !== "" && Number.isFinite(Number(v));

// ── Need assessment ─────────────────────────────────────────────────────

const scoreOf = (candidate) => bestAvailableScore(candidate?.qualification);

/** Practical candidates ordered by the real acoustic score; unscored ones keep screening order after. */
function orderByEvidence(practical) {
  const scored = [];
  const unscored = [];
  for (const candidate of practical) {
    const score = scoreOf(candidate);
    (score ? scored : unscored).push({ candidate, score });
  }
  scored.sort((a, b) => compareBestAvailable(a.score, b.score));
  return [...scored, ...unscored].map((entry) => entry.candidate);
}

/**
 * Decide how much additional search the baseline evidence justifies.
 *
 * @param {{practical:Array, qualified:{status:string,target:object|null,bestAvailable:object|null}}} p
 *   practical: the refined, verified front/rear arrangements (screening order).
 *   qualified: selectQualifiedCandidate() result for them.
 * @returns {{level:number, reasons:string[], seeds:Array}}
 */
export function assessAdaptiveNeed({ practical, qualified }) {
  const list = Array.isArray(practical) ? practical : [];
  if (!list.length) return { level: ADAPTIVE_LEVEL.NONE, reasons: ["no-assessed-arrangement"], seeds: [] };
  // Incomplete evidence cannot be improved by looking elsewhere.
  if (qualified?.status === RECOMMENDATION_STATUS.UNABLE) {
    return { level: ADAPTIVE_LEVEL.NONE, reasons: ["evidence-incomplete"], seeds: [] };
  }

  const ordered = orderByEvidence(list);
  const reasons = [];
  let level = ADAPTIVE_LEVEL.NONE;
  const raise = (to, reason) => { level = Math.max(level, to); reasons.push(reason); };

  const best = qualified?.target || qualified?.bestAvailable || ordered[0];
  const bestScore = scoreOf(best);

  if (qualified?.status === RECOMMENDATION_STATUS.NOT_RECOMMENDED) {
    raise(ADAPTIVE_LEVEL.STRONG, "no-arrangement-meets-criteria");
    const failures = Array.isArray(best?.qualification?.failures) ? best.qualification.failures : [];
    if (failures.some((f) => f.group === "rsp" || f.group === "primary")) reasons.push("primary-response-quality");
    if (failures.some((f) => f.group === "secondary")) reasons.push("seating-consistency");
  } else if (bestScore) {
    const marginal = ADAPTIVE_TRIGGERS.marginalShareOfLimit * PROVISIONAL_P20_LIMIT_DB;
    if (Math.max(bestScore.primary, bestScore.secondary) > marginal) raise(ADAPTIVE_LEVEL.MODERATE, "limited-seating-consistency-margin");
  }

  if (finite(best?.screening?.primarySevereProblemCount) && best.screening.primarySevereProblemCount > 0) {
    raise(ADAPTIVE_LEVEL.MODERATE, "broad-primary-cancellation");
  }

  const promising = ordered.map(scoreOf).filter(Boolean).slice(0, 3);
  if (promising.length === 3 && promising[2].main - promising[0].main > ADAPTIVE_TRIGGERS.candidateSpreadDb) {
    raise(ADAPTIVE_LEVEL.MODERATE, "promising-arrangements-differ");
  }

  return { level, reasons, seeds: ordered, best };
}

// ── Candidate generation ────────────────────────────────────────────────

const inRange = (axis, value) => {
  const range = axis === "x" ? FRONT_REAR_RANGE : SIDE_RANGE;
  return value >= range.min - 1e-9 && value <= range.max + 1e-9;
};

/** Axes along which a source may move and still stay on a wall. */
function wallAxes(source) {
  const axes = [];
  if (source.yNorm <= 0 || source.yNorm >= 1) axes.push("x");
  if (source.xNorm <= 0 || source.xNorm >= 1) axes.push("y");
  return axes;
}

const moved = (source, axis, delta) => {
  const next = r3(source[`${axis}Norm`] + delta);
  if (!inRange(axis, next)) return null;
  return { ...source, [`${axis}Norm`]: next };
};

function mirrorPairs(sources) {
  const pairs = [];
  for (let i = 0; i < sources.length; i += 1) {
    for (let j = i + 1; j < sources.length; j += 1) {
      const a = sources[i];
      const b = sources[j];
      if (a.yNorm === b.yNorm && Math.abs(a.xNorm + b.xNorm - 1) < 1e-6 && a.xNorm !== b.xNorm) pairs.push([i, j, "x"]);
      else if (a.xNorm === b.xNorm && Math.abs(a.yNorm + b.yNorm - 1) < 1e-6 && a.yNorm !== b.yNorm) pairs.push([i, j, "y"]);
    }
  }
  return pairs;
}

function seedMoves(seed, steps) {
  const sources = seed.sources.map((s) => ({ xNorm: s.xNorm, yNorm: s.yNorm }));
  const mirrored = [];
  const individual = [];
  for (const step of steps) {
    for (const [i, j, axis] of mirrorPairs(sources)) {
      for (const sign of [-1, 1]) {
        const a = moved(sources[i], axis, sign * step);
        const b = moved(sources[j], axis, -sign * step);
        if (!a || !b) continue;
        const next = sources.map((s, k) => (k === i ? a : k === j ? b : s));
        mirrored.push({ sources: next, symmetric: true });
      }
    }
    for (let i = 0; i < sources.length; i += 1) {
      for (const axis of wallAxes(sources[i])) {
        for (const sign of [-1, 1]) {
          const a = moved(sources[i], axis, sign * step);
          if (!a) continue;
          individual.push({ sources: sources.map((s, k) => (k === i ? a : s)), symmetric: false });
        }
      }
    }
  }
  return { mirrored, individual };
}

/**
 * The bounded additional candidates for a need level. Every candidate sits on a
 * wall next to a promising arrangement; duplicates of anything already known,
 * layouts SUB3-12 cabinets cannot be built to, and A-prohibited layouts are
 * removed BEFORE the budget is applied, so the budget buys only genuine,
 * distinct, buildable arrangements.
 *
 * @param {object} p
 * @param {number} p.level
 * @param {number} p.wave zero-based wave index within the level's budget
 * @param {Array} p.seeds ranked promising arrangements
 * @param {Set<string>} p.known physical fingerprints already evaluated
 * @param {{widthM:number,lengthM:number}} p.roomDims
 */
export function generateAdaptiveCandidates({ level, wave = 0, seeds, known, roomDims, eligible = () => true }) {
  const levelBudget = ADAPTIVE_BUDGETS[level];
  const budget = levelBudget?.waves[wave];
  if (!budget) return { candidates: [], generatedCount: 0, infeasibleCount: 0 };

  const seen = new Set(known);
  const mirroredAll = [];
  const individualAll = [];
  const picked = (Array.isArray(seeds) ? seeds : []).slice(0, levelBudget.seeds);
  picked.forEach((seed) => {
    const moves = seedMoves(seed, budget.stepsNorm);
    moves.mirrored.forEach((m) => mirroredAll.push({ seed, ...m }));
    moves.individual.forEach((m) => individualAll.push({ seed, ...m }));
  });

  let infeasibleCount = 0;
  let generatedCount = 0;
  const viable = [];
  // Symmetry-preserving moves first, then single-source moves.
  for (const move of [...mirroredAll, ...individualAll]) {
    const familyId = move.seed.familyId;
    const id = `${familyId}:${move.sources.map((s) => `${s.xNorm}_${s.yNorm}`).join("|")}`;
    const candidate = {
      id,
      familyId,
      sources: move.sources,
      searchTier: 3,
      symmetryState: move.symmetric ? (move.seed.symmetryState || "symmetric") : "asymmetric",
      seedDisplacement: 0,
    };
    if (!eligible(candidate)) continue;
    const fp = buildPhysicalArrangementFingerprint(candidate);
    if (seen.has(fp)) continue;
    seen.add(fp);
    generatedCount += 1;
    if (roomDims && !stage1CandidateFeasibility(candidate, roomDims).feasible) { infeasibleCount += 1; continue; }
    viable.push(candidate);
  }
  const accepted = filterAProhibited(viable).accepted;
  return { candidates: accepted.slice(0, budget.maxCandidates), generatedCount, infeasibleCount };
}

/**
 * Which newly screened arrangements are promising enough to refine: those that
 * would rank inside the existing refinement pool size against the existing
 * practical discovery results, up to the level's slot budget.
 *
 * @param {Array} existingFrontRear discovery results of existing practical arrangements
 * @param {Array} adaptiveFrontRear discovery results of the new arrangements
 * @param {(a:object,b:object)=>number} compare screening comparator
 */
export function selectAdaptiveRefinements({ existingFrontRear, adaptiveFrontRear, compare, poolSize, slots }) {
  if (!(slots > 0)) return [];
  const ranked = [...existingFrontRear, ...adaptiveFrontRear].sort(compare);
  const inPool = new Set(ranked.slice(0, poolSize));
  return adaptiveFrontRear
    .filter((c) => inPool.has(c))
    .sort(compare)
    .slice(0, slots);
}

/** Number of waves the level allows. */
export const adaptiveWaveCount = (level) => ADAPTIVE_BUDGETS[level]?.waves.length ?? 0;

export const adaptiveRefineSlots = (level) => ADAPTIVE_BUDGETS[level]?.refineSlots ?? 0;
/** Refinements a single wave may use; the rest are kept for a later wave that earns them. */
export const adaptiveRefinePerWave = (level) => ADAPTIVE_BUDGETS[level]?.refinePerWave ?? 0;

/**
 * Whether a refined arrangement is a meaningful acoustic gain over the baseline's
 * best: it qualifies where the best does not, or it lowers the worst response
 * deviation (or the Primary or Secondary seat deviation, without the worst getting
 * worse) by at least the meaningful-gain threshold. Real refined evidence only.
 */
export function improvesOnBaselineBest(refined, best) {
  const a = scoreOf(refined);
  const b = scoreOf(best);
  if (!a || !b) return false;
  if (refined?.qualification?.status === "qualifies" && best?.qualification?.status !== "qualifies") return true;
  const gain = ADAPTIVE_TRIGGERS.meaningfulGainDb;
  if (a.main <= b.main - gain) return true;
  return a.main <= b.main && (a.primary <= b.primary - gain || a.secondary <= b.secondary - gain);
}

/** The real, unrounded acoustic score of the best assessed arrangement (null when none). */
export function summariseBestEvidence({ practical, qualified }) {
  const best = qualified?.target || qualified?.bestAvailable || null;
  const score = scoreOf(best) || (practical || []).map(scoreOf).filter(Boolean).sort(compareBestAvailable)[0] || null;
  return score ? { main: score.main, primary: score.primary, secondary: score.secondary } : null;
}