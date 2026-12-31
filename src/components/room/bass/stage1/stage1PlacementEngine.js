import { isApprovedStage1Arrangement } from './stage1FamilyRegistry';
import { allowsStage1AutomaticPlacement } from './stage1AutomaticPlacementPolicy';
// stage1PlacementEngine.js
// Stage 1 search orchestration: generate → evaluate → screen → fine search → rank.
// Product-independent. Evaluation is dispatched to a bounded pool of workers via
// runBoundedConfirmations; generation, ranking, finalist selection and
// A-prohibition validation are unchanged from the serial engine.
//
// PHASE BARRIER (mandatory):
//   COARSE GENERATION → COARSE EVALUATION (bounded concurrent) → WAIT FOR ALL
//   → COARSE RANKING / SHORTLIST → FINE GENERATION FROM SHORTLIST
//   → FINE EVALUATION (bounded concurrent) → WAIT FOR ALL → FINALIST SELECTION.
//   No fine candidate is evaluated before the coarse shortlist is complete.

import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "../best-layout/bestSubLayoutPhysicsSnapshot";
import {
  STAGE1_FINALIST_COUNT,
  STAGE1_DIVERSITY_MIN_DISPLACEMENT_NORM,
  STAGE1_CONCURRENCY,
  STAGE1_POINTS_PER_OCTAVE,
  STAGE1_REFINEMENT_POINTS_PER_OCTAVE,
  STAGE1_REFINEMENT_POOL_SIZE,
  STAGE1_REFINEMENT_SIDE_WALL_SUB_CAP,
  STAGE1_REFINEMENT_ADDED_SLOTS,
} from "./stage1Constants";
import { generateFineCandidates } from "./stage1CandidateGenerator";
import { stage1CandidateLibrary } from "./stage1CandidateLibrary";
import { verifiedFinalist, finalistKey } from "./stage1FinalistEvidence";
import { computeStage1Fingerprint } from "./stage1Fingerprint";
import { compareScreeningResults } from "./stage1Screening";
import { compareRefinedEvidence } from "./stage1ElectronicOptimisation";
import { FAMILY_IDS } from "./stage1FamilyRegistry";
import { isThreeSubFamily, threeSubFamilyBestParam } from "./stage1ThreeSubFamilies.js";
import { validateAProhibition } from "./stage1GeometryValidator";
import { runBoundedConfirmations } from "../improveBassV2/runBoundedConfirmations.js";
import { isWallReferencePoint, COORDINATE_SPACE } from "../stage2/installableWallCentreAuthority";
import { dedupeByPhysicalArrangement, buildPhysicalArrangementFingerprint } from "./stage1PhysicalArrangementFingerprint";
import { selectQualifiedCandidate, QUALIFICATION_CRITERIA_VERSION } from "./stage1AcousticQualification";
import { compactRefinedCandidates } from "./stage1RefinedRetention";
import { selectPreliminaryPlacement } from "../bda/stage1CancellationJudgement";
import { PRELIMINARY_CANCELLATION_VERSION } from '../bda/stage1PrimaryNullMarkers';
import { createSourceTransferStore } from "./stage1SourceTransferStore";
import {
  STAGE1_ADAPTIVE_SEARCH_VERSION,
  assessAdaptiveNeed,
  generateAdaptiveCandidates,
  selectAdaptiveRefinements,
  adaptiveWaveCount,
  adaptiveRefineSlots,
  adaptiveRefinePerWave,
  improvesOnBaselineBest,
  summariseBestEvidence,
} from "./stage1AdaptiveSearch";

const round = (v, d = 3) => Number(Number(v || 0).toFixed(d));
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

// ── Refinement pool wall-classification helpers ─────────────────────────
// A source is on a front/rear wall when yNorm is 0 or 1 (a corner counts as
// front/rear — a corner subwoofer is practically a front/rear placement).
// Side-wall-only is xNorm 0/1 with 0 < yNorm < 1 (not a corner). Used only to
// guarantee credible front/rear representation inside the refinement pool.
function isFrontRearSource(source) {
  const y = Number(source?.yNorm);
  return Number.isFinite(y) && (y <= 0 || y >= 1);
}
function isSideWallOnlySource(source) {
  const x = Number(source?.xNorm);
  const y = Number(source?.yNorm);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const onSide = x <= 0 || x >= 1;
  const onFrontRear = y <= 0 || y >= 1;
  return onSide && !onFrontRear;
}
function isFrontRearArrangement(candidate) {
  const sources = Array.isArray(candidate?.sources) ? candidate.sources : [];
  if (sources.length === 0) return false;
  return isApprovedStage1Arrangement(sources) && sources.every(isFrontRearSource);
}
function isSideWallArrangement(candidate) {
  const sources = Array.isArray(candidate?.sources) ? candidate.sources : [];
  if (sources.length === 0) return false;
  return sources.some(isSideWallOnlySource);
}

/**
 * Select the bounded refinement pool from the 8 PPO discovery ranking:
 * the top wall-only candidates, with a side-wall sub-cap so credible
 * front/rear candidates are always retained independently of side-wall
 * candidates. Capped at STAGE1_REFINEMENT_POOL_SIZE (validated 12–15 range).
 * @private
 */
function selectRefinementPool(rankedWallOnly) {
  const pool = [];
  let sideWallCount = 0;
  for (const candidate of rankedWallOnly) {
    if (pool.length >= STAGE1_REFINEMENT_POOL_SIZE) break;
    const isSide = isSideWallArrangement(candidate);
    if (isSide && sideWallCount >= STAGE1_REFINEMENT_SIDE_WALL_SUB_CAP) continue;
    pool.push(candidate);
    if (isSide) sideWallCount += 1;
  }
  // If the pool is not full and side-wall candidates were the only ones left,
  // fill the remaining slots so the pool still uses the validated size.
  if (pool.length < STAGE1_REFINEMENT_POOL_SIZE) {
    for (const candidate of rankedWallOnly) {
      if (pool.length >= STAGE1_REFINEMENT_POOL_SIZE) break;
      if (pool.includes(candidate)) continue;
      pool.push(candidate);
    }
  }
  return pool;
}

/**
 * Extract the best parameter q from a parameterised family candidate.
 */
function extractBestParam(candidate) {
  if (!candidate?.sources?.length) return 0.25;
  // For C_FRONT_PAIR / RP22_C / RP22_D: first source xNorm is q (or 1-q)
  const s = candidate.sources[0];
  const q = s.xNorm < 0.5 ? s.xNorm : 1 - s.xNorm;
  return q;
}

/**
 * Select finalists with family diversity.
 * Walks the ranked list, retaining the best from each family, then filling
 * remaining slots with materially different candidates.
 */
function selectFinalists(ranked, quantity) {
  const maxFinalists = STAGE1_FINALIST_COUNT[quantity] || 5;
  const finalists = [];
  const familiesSeen = new Set();

  // First pass: best from each family
  for (const candidate of ranked) {
    if (finalists.length >= maxFinalists) break;
    if (!familiesSeen.has(candidate.familyId)) {
      finalists.push(candidate);
      familiesSeen.add(candidate.familyId);
    }
  }

  // Second pass: fill with materially different candidates
  for (const candidate of ranked) {
    if (finalists.length >= maxFinalists) break;
    if (familiesSeen.has(candidate.familyId)) {
      // Same family — check material difference from existing finalists of same family
      const sameFamilyFinalists = finalists.filter((f) => f.familyId === candidate.familyId);
      const isMateriallyDifferent = sameFamilyFinalists.every((f) => {
        const maxDisp = Math.max(...candidate.sources.map((cs, i) => {
          const fs = f.sources[i];
          if (!fs) return 1;
          return Math.sqrt((cs.xNorm - fs.xNorm) ** 2 + (cs.yNorm - fs.yNorm) ** 2);
        }));
        return maxDisp >= STAGE1_DIVERSITY_MIN_DISPLACEMENT_NORM;
      });
      if (isMateriallyDifferent) {
        finalists.push(candidate);
        familiesSeen.add(candidate.familyId);
      }
    }
  }

  return finalists.slice(0, maxFinalists);
}

/**
 * Build the runFn closure for runBoundedConfirmations: dispatch one candidate
 * to the evaluation pool and time it. Rejects on worker error so the bounded
 * runner records an isolated failure (never aborts siblings).
 */
function makeEvaluationRunFn(pool, store) {
  return async function runFn(candidate) {
    const t0 = now();
    const sourceTransfers = store.forCandidate(candidate, STAGE1_POINTS_PER_OCTAVE);
    const result = sourceTransfers
      ? await pool.evaluate(candidate, { sourceTransfers })
      : await pool.evaluate(candidate);
    return { result, workerMs: now() - t0 };
  };
}

/**
 * Build the runFn for the 32 PPO refinement pass: dispatch one candidate to
 * the evaluation pool at the refinement resolution and request compact 20–80
 * Hz response evidence so the preview graph and the displayed metrics share
 * the same response. Rejects on worker error so the bounded runner records an
 * isolated failure (never aborts siblings).
 */
function makeRefinementRunFn(pool, store, electronic = false) {
  return async function runFn(candidate) {
    const t0 = now();
    // Preserve the 8 PPO discovery screening as diagnostics before the refined
    // (32 PPO) screening overwrites it on the spread result.
    const discoveryScreening = candidate?.screening ? { ...candidate.screening } : null;
    const result = await pool.evaluate(candidate, {
      pointsPerOctave: STAGE1_REFINEMENT_POINTS_PER_OCTAVE,
      returnResponseEvidence: true,
      sourceTransfers: store.forCandidate(candidate, STAGE1_REFINEMENT_POINTS_PER_OCTAVE),
      // ADI: the refined evaluation is the demonstrated electronically optimised
      // prediction (stage1ElectronicOptimisation); the neutral one is kept beside it.
      electronic,
    });
    if (result) result.discoveryScreening = discoveryScreening;
    return { result, workerMs: now() - t0 };
  };
}

/**
 * Collect non-null evaluated candidates from bounded-runner results, in
 * ORIGINAL job order. Null results (incomplete transfers) and isolated
 * failures are skipped — exactly the serial engine's `if (evaluated) push`
 * behaviour, with order preserved by runBoundedConfirmations' index-based
 * result array.
 */
function collectEvaluated(entries) {
  const out = [];
  for (const entry of entries) {
    if (entry && entry.ok && entry.result != null) out.push(entry.result);
  }
  return out;
}

/**
 * Run Stage 1 search for a single quantity.
 * @param {object} params
 * @param {object} params.pool - A Stage 1 evaluation pool (has evaluate(candidate)).
 * @param {number} [params.stage1Concurrency] - Max concurrent evaluations (default 3).
 * @returns {Promise<object>} Stage 1 result for this quantity.
 */
export async function runStage1SearchForQuantity({
  roomDims,
  rspPosition,
  seatingPositions,
  physicsOptions,
  quantity,
  generationId,
  pool,
  stage1Concurrency = STAGE1_CONCURRENCY,
  // Added placement coverage is part of the search. The switch exists so tests and
  // measurements can run the existing search alone for comparison.
  includeAddedCoverage = true,
  // Adaptive additional search (stage1AdaptiveSearch). Runs only when the baseline
  // evidence justifies it; the switch exists so tests and measurements can run the
  // baseline search alone for comparison.
  adaptive = true,
  // Source transfers calculated for this search. A full search shares one store
  // across its quantities; a lone quantity creates its own.
  sourceStore = null,
  // Optional live progress reporter (stage1SearchProgress). Observes completed
  // evaluations only; it never influences candidates, ranking or results.
  progress = null,
  // Demonstrated electronic optimisation of the refined arrangements. The switch exists
  // so tests and measurements can run the neutral search alone for comparison.
  electronic = true,
  preliminaryLayoutAdvice = false,
}) {
  const started = performance.now();
  const compareRefined = electronic ? compareRefinedEvidence : compareScreeningResults;
  const W = Number(roomDims.widthM);
  const L = Number(roomDims.lengthM);

  const isAborted = () => !!(generationId && generationId.cancelled);
  const store = sourceStore || createSourceTransferStore(pool);
  const evaluationRunFn = makeEvaluationRunFn(pool, store);
  // Coarse and fine evaluations are counted as they genuinely complete.
  const runFn = progress
    ? async (candidate, index) => {
      const entry = await evaluationRunFn(candidate, index);
      progress.record(quantity, entry?.result);
      return entry;
    }
    : evaluationRunFn;

  // ── Coarse search ───────────────────────────────────────────────────
  // The same candidate library and installation decision as the Guide. Added
  // coverage is screened in the same coarse phase, ranked by the same comparator,
  // and competes on the same evidence as every existing candidate.
  const { existing, added, buildable: isBuildable,
    rejected, familyCoverage, installation } =
    stage1CandidateLibrary(quantity, roomDims, { includeAddedCoverage });
  // Exclude non-mirrored automatic candidates before evaluation, not merely at
  // the final recommendation. Guide and manual assessment stay unrestricted.
  const eligible = candidate => allowsStage1AutomaticPlacement(candidate, roomDims);
  const existingCandidates = existing.filter(eligible);
  const addedCandidates = added.filter(eligible);
  for (const added of addedCandidates) {
    familyCoverage[added.familyId] = (familyCoverage[added.familyId] || 0) + 1;
  }
  // Physical feasibility, BEFORE any acoustic evaluation: only layouts that SUB3-12
  // cabinets can actually be built to are searched, ranked or recommended. A layout
  // is never offered because a smaller cabinet might theoretically fit.
  let physicallyInfeasibleCount = 0;
  const buildable = (list) => list.filter((candidate) => {
    if (!eligible(candidate)) return false;
    if (isBuildable(candidate)) return true;
    physicallyInfeasibleCount += 1;
    return false;
  });
  const coarseCandidates = buildable([...existingCandidates, ...addedCandidates]);

  // Guard: if already cancelled before the coarse phase launches, do not
  // enter the bounded runner (it would never launch a job and never settle).
  if (isAborted()) return null;

  progress?.setPhase("evaluating");
  await store.ensure(coarseCandidates, STAGE1_POINTS_PER_OCTAVE);
  if (isAborted()) return null;

  const coarseRun = await runBoundedConfirmations({
    jobs: coarseCandidates,
    maxConcurrency: stage1Concurrency,
    runFn,
    isAborted,
  });
  if (isAborted()) return null;

  const coarseResults = collectEvaluated(coarseRun.results);
  coarseResults.sort(compareScreeningResults);

  // ── Fine search for parameterised families ──────────────────────────
  // Fine candidates depend on the coarse shortlist (bestInFamily / bestParam),
  // so the fine phase CANNOT start before the coarse phase completes. The
  // phase barrier is the `await` on the coarse run above.
  const parameterisedFamilies = [
    FAMILY_IDS.C_FRONT_PAIR,
    FAMILY_IDS.FRONT_THIRD_PAIR,
    FAMILY_IDS.REAR_QUARTER_PAIR,
    FAMILY_IDS.REAR_THIRD_PAIR,
    FAMILY_IDS.RP22_C,
    FAMILY_IDS.FOUR_THIRD_PAIRS,
    FAMILY_IDS.RP22_D,
    // Three-source families refine the mirrored pair they were built around.
    FAMILY_IDS.THREE_FRONT_SINGLE_REAR_PAIR,
    FAMILY_IDS.THREE_FRONT_PAIR_REAR_SINGLE,
  ];

  // Build the fine job list in family-then-candidate order (the same nested
  // order the serial engine iterated), skipping duplicates of coarse
  // candidates. Cancellation is honoured between families.
  const fineJobs = [];
  const fineCandidatesToCheck = [];
  for (const familyId of parameterisedFamilies) {
    if (isAborted()) return null;
    const hasFamily = coarseResults.some((r) => r.familyId === familyId);
    if (!hasFamily) continue;
    const bestInFamily = coarseResults.find((r) => r.familyId === familyId);
    if (!bestInFamily) continue;
    const bestParam = isThreeSubFamily(familyId)
      ? threeSubFamilyBestParam(bestInFamily)
      : extractBestParam(bestInFamily);
    const fineCandidates = generateFineCandidates(familyId, bestParam);
    for (const candidate of fineCandidates) {
      const exists = coarseResults.some((r) => r.id === candidate.id);
      if (exists) continue;
      fineCandidatesToCheck.push(candidate);
    }
  }
  fineJobs.push(...buildable(fineCandidatesToCheck));

  if (isAborted()) return null;

  // The arrangements the existing search generates (coarse + fine). Everything the
  // existing search would have shortlisted and refined is identified by these.
  const existingFingerprints = new Set(
    [...existingCandidates, ...fineJobs].map(buildPhysicalArrangementFingerprint),
  );
  const isExistingArrangement = (candidate) =>
    existingFingerprints.has(buildPhysicalArrangementFingerprint(candidate));

  await store.ensure(fineJobs, STAGE1_POINTS_PER_OCTAVE);
  if (isAborted()) return null;

  const fineRun = await runBoundedConfirmations({
    jobs: fineJobs,
    maxConcurrency: stage1Concurrency,
    runFn,
    isAborted,
  });
  if (isAborted()) return null;

  const fineResults = collectEvaluated(fineRun.results);

  // ── Combine and rank ────────────────────────────────────────────────
  const allResults = [...coarseResults, ...fineResults];

  // Deduplicate by id
  const seen = new Map();
  for (const r of allResults) seen.set(r.id, r);
  let deduped = Array.from(seen.values());
  deduped.sort(compareScreeningResults);

  // ── Collapse physical duplicates before the shortlist limit ────────
  // Different search-family names can resolve to the same physical
  // arrangement (same quantity, same multiset of cabinet centres). The id
  // encodes the family name, so id-based dedup leaves both; the family-
  // diversity finalist pass would then waste a slot on a physical
  // duplicate. Collapsing here — on the actual evaluated coordinates,
  // permutation-invariant, keeping the highest-ranked representative —
  // removes duplicates BEFORE the shortlist limit is applied, so a
  // duplicate family can no longer exclude a genuinely distinct candidate.
  // No acoustic physics, scoring weights or Stage 2 geometry are touched.
  let physicallyDistinct = dedupeByPhysicalArrangement(deduped);

  // ── Wall-only filter before finalist selection ─────────────────────
  // All recommended positions must correspond to genuine wall-boundary
  // placements. Freestanding and room-interior arrangements (e.g. RP22_E
  // inset variants at 0.08, 0.08) are excluded BEFORE the finalist
  // shortlist is selected, so valid wall arrangements are not lost through
  // the five-finalist truncation. A source is wall-boundary when xNorm is
  // 0 or 1 (left/right wall) OR yNorm is 0 or 1 (front/rear wall). This
  // uses the existing isWallReferencePoint authority — no new geometry.
  const wallBoundary = (list) => list.filter((candidate) =>
    candidate.sources.every((source) =>
      isWallReferencePoint(source.xNorm, source.yNorm)));
  let wallOnly = wallBoundary(physicallyDistinct);
  const fingerprint = computeStage1Fingerprint({roomDims, rspPosition, seatingPositions, physicsOptions});

  // ── 32 PPO refinement of the bounded finalist pool ─────────────────
  // The validated approach: re-evaluate a bounded pool of the top 8 PPO
  // discovery candidates at 32 PPO, then re-rank by the refined screening
  // metrics and select the five finalists from the refined set. The refined
  // response evidence is stored on each finalist so the preview graph and the
  // displayed metrics describe the SAME response (no routine 96 PPO path).
  // The mode bank is resolution-independent, so the shared preparedModes is
  // reused; only the frequency axis changes.
  // The refinement pool the existing search selects is kept WHOLE, so added
  // candidates can never crowd out an arrangement the existing search already
  // validated. Added candidates that rank inside the combined top pool take a few
  // extra slots (bounded), competing on the same ranking as everything else.
  const existingRefinementPool = selectRefinementPool(wallOnly.filter(isExistingArrangement));
  let refinementPool = existingRefinementPool;
  if (addedCandidates.length > 0) {
    const kept = new Set(existingRefinementPool.map(buildPhysicalArrangementFingerprint));
    const extra = selectRefinementPool(wallOnly)
      .filter((c) => !kept.has(buildPhysicalArrangementFingerprint(c)))
      .slice(0, STAGE1_REFINEMENT_ADDED_SLOTS);
    refinementPool = [...existingRefinementPool, ...extra];
  }
  let refinementResults = [];
  let refinementStats = null;
  if (refinementPool.length > 0 && !isAborted()) {
    progress?.setPhase("refining");
    await store.ensure(refinementPool, STAGE1_REFINEMENT_POINTS_PER_OCTAVE);
    if (isAborted()) return null;
    const refinementRun = await runBoundedConfirmations({
      jobs: refinementPool,
      maxConcurrency: stage1Concurrency,
      runFn: makeRefinementRunFn(pool, store, electronic),
      isAborted,
    });
    if (isAborted()) return null;
    refinementResults = collectEvaluated(refinementRun.results);
    refinementStats = refinementRun.stats;
  }

  // ── Adaptive additional search ──────────────────────────────────────
  // The baseline above is complete and unchanged. Its refined, qualified evidence
  // now decides whether a small bounded search next to the promising arrangements
  // is worthwhile. Good results end here with no extra calculation.
  let adaptiveSearch = null;
  let adaptiveEvaluatedCount = 0;
  if (adaptive && !isAborted()) {
    const baselinePractical = refinementResults.filter(f => isFrontRearArrangement(f) &&
      verifiedFinalist(f, quantity, fingerprint, seatingPositions)).sort(compareRefined);
    const baselineQualified = selectQualifiedCandidate(baselinePractical, f => finalistKey(f, quantity, fingerprint));
    const need = assessAdaptiveNeed({ practical: baselinePractical, qualified: baselineQualified });
    adaptiveSearch = {
      version: STAGE1_ADAPTIVE_SEARCH_VERSION,
      level: need.level,
      reasons: need.reasons,
      before: summariseBestEvidence({ practical: baselinePractical, qualified: baselineQualified }),
      after: null,
      wavesRun: 0,
      candidateCount: 0,
      evaluatedCount: 0,
      refinedCount: 0,
      infeasibleCount: 0,
    };
    if (need.level > 0) {
      // Waves of increasing distance from the promising arrangements. Each wave's
      // most promising arrangements are refined at once, and a further wave runs
      // only when that refined evidence shows a meaningful acoustic gain over the
      // baseline's best. Otherwise the search stops there.
      let slotsLeft = adaptiveRefineSlots(need.level);
      for (let wave = 0; wave < adaptiveWaveCount(need.level) && !isAborted(); wave += 1) {
        const generated = generateAdaptiveCandidates({
          level: need.level,
          wave,
          seeds: need.seeds,
          known: new Set(physicallyDistinct.map(buildPhysicalArrangementFingerprint)),
          roomDims,
          eligible,
        });
        generated.candidates = generated.candidates.filter(candidate => eligible(candidate) && installation.accept(candidate));
        adaptiveSearch.candidateCount += generated.candidates.length;
        adaptiveSearch.infeasibleCount += generated.infeasibleCount;
        if (generated.candidates.length === 0) continue;
        progress?.setPhase("exploring");
        await store.ensure(generated.candidates, STAGE1_POINTS_PER_OCTAVE);
        if (isAborted()) return null;
        const exploreRun = await runBoundedConfirmations({
          jobs: generated.candidates,
          maxConcurrency: stage1Concurrency,
          runFn,
          isAborted,
        });
        if (isAborted()) return null;
        const explored = collectEvaluated(exploreRun.results);
        adaptiveSearch.wavesRun = wave + 1;
        adaptiveSearch.evaluatedCount += explored.length;
        adaptiveEvaluatedCount = adaptiveSearch.evaluatedCount;

        // The new arrangements join the discovery set under the same ranking,
        // physical de-duplication and wall filter as every other candidate.
        const waveIds = new Set(explored.map((c) => c.id));
        deduped = [...deduped.filter((c) => !waveIds.has(c.id)), ...explored];
        deduped.sort(compareScreeningResults);
        physicallyDistinct = dedupeByPhysicalArrangement(deduped);
        wallOnly = wallBoundary(physicallyDistinct);

        const toRefine = selectAdaptiveRefinements({
          existingFrontRear: wallOnly.filter((c) => isExistingArrangement(c) && isFrontRearArrangement(c)),
          adaptiveFrontRear: wallOnly.filter((c) => waveIds.has(c.id) && isFrontRearArrangement(c)),
          compare: compareScreeningResults,
          poolSize: STAGE1_REFINEMENT_POOL_SIZE,
          slots: Math.min(slotsLeft, adaptiveRefinePerWave(need.level)),
        });
        if (toRefine.length === 0 || isAborted()) break;
        progress?.setPhase("refining");
        await store.ensure(toRefine, STAGE1_REFINEMENT_POINTS_PER_OCTAVE);
        if (isAborted()) return null;
        const adaptiveRefinement = await runBoundedConfirmations({
          jobs: toRefine,
          maxConcurrency: stage1Concurrency,
          runFn: makeRefinementRunFn(pool, store, electronic),
          isAborted,
        });
        if (isAborted()) return null;
        const refinedAdaptive = collectEvaluated(adaptiveRefinement.results)
          .filter(f => isFrontRearArrangement(f) && verifiedFinalist(f, quantity, fingerprint, seatingPositions));
        slotsLeft -= toRefine.length;
        adaptiveSearch.refinedCount += toRefine.length;
        refinementResults = [...refinementResults, ...collectEvaluated(adaptiveRefinement.results)];
        if (!refinedAdaptive.some((f) => improvesOnBaselineBest(f, need.best))) break;
        if (slotsLeft <= 0) break;
      }
    }
  }

  // The refinement runFn already preserved the 8 PPO discovery screening on
  // each refined result as `discoveryScreening`; `screening` is the refined
  // 32 PPO screening used for ranking and display. Index refined results by id.
  const refinedByFamilyAndId = new Map();
  for (const refined of refinementResults) {
    refinedByFamilyAndId.set(refined.id, refined);
  }

  // Build the refined candidate set: prefer the 32 PPO refined result where
  // available, falling back to the 8 PPO discovery result for any pool
  // candidate whose refinement transfer did not complete. Then re-rank by the
  // (now refined) screening metrics.
  const refinedSet = wallOnly.map((candidate) => {
    const refined = refinedByFamilyAndId.get(candidate.id);
    if (refined) return refined;
    return candidate;
  });
  refinedSet.sort(compareRefined);

  // ── Select finalists with diversity (from the refined set) ─────────
  const finalists = selectFinalists(refinedSet, quantity);

  // ── Retain validated qualifying finalists of the existing search ───────
  // Added candidates compete for the finalist list on the same ranking. An
  // arrangement the existing search would have shortlisted, that practically
  // qualifies on its own verified evidence, is never dropped from the list by
  // that competition (the list may then exceed the usual count by those retained).
  if (addedCandidates.length > 0 || adaptiveEvaluatedCount > 0) {
    const listed = new Set(finalists.map(buildPhysicalArrangementFingerprint));
    for (const existing of selectFinalists(refinedSet.filter(isExistingArrangement), quantity)) {
      const key = buildPhysicalArrangementFingerprint(existing);
      if (listed.has(key)) continue;
      const validated = isFrontRearArrangement(existing)
        && verifiedFinalist(existing, quantity, fingerprint, seatingPositions)
        && selectQualifiedCandidate([existing], (f) => finalistKey(f, quantity, fingerprint)).target;
      if (!validated) continue;
      finalists.push(existing);
      listed.add(key);
    }
  }

  // ── A-prohibition validation on finalists ──────────────────────────
  let aProhibitionPass = true;
  for (const f of finalists) {
    const validation = validateAProhibition(f.sources);
    if (!validation.passes) {
      aProhibitionPass = false;
      break;
    }
  }

  const elapsedMs = performance.now() - started;

  // Build compact result (no heavy transfer data — just screening + coordinates
  // + the compact 20–80 Hz response evidence shared by graph and metrics).
  const compact = (f) => ({
    id: f.id,
    familyId: f.familyId,
    sources: f.sources.map((s) => ({
      xNorm: s.xNorm,
      yNorm: s.yNorm,
      // Each source's coordinate domain is determined by its position: a
      // point on a wall boundary (xNorm 0/1 or yNorm 0/1) is a WALL reference
      // Stage 2 offsets into the room; an inset point is already a cabinet
      // centre and is used directly. The domain is explicit, never inferred
      // after the fact, so a valid inset position is resolved rather than
      // rejected as a malformed wall reference.
      coordinateSpace: isWallReferencePoint(s.xNorm, s.yNorm)
        ? COORDINATE_SPACE.WALL_REFERENCE
        : COORDINATE_SPACE.CABINET_CENTRE,
      x: round(s.xNorm * W, 3),
      y: round(s.yNorm * L, 3),
      // x, y stay the wall reference; z is the installed acoustic-centre height.
      z: installation.centre(s).z,
    })),
    // `screening` is the refined 32 PPO screening (ranking + display).
    screening: f.screening,
    // `discoveryScreening` (8 PPO) is retained for diagnostics only.
    discoveryScreening: f.discoveryScreening || null,
    // Compact 20–80 Hz response evidence shared by the preview graph and the
    // displayed metrics. Null for finalists without a refinement pass.
    responseEvidence: f.responseEvidence || null,
    // ADI-03 provisional acoustic qualification (compact, keyed to the evidence).
    qualification: f.qualification || null,
    preliminaryAcoustics: f.preliminaryAcoustics || null,
    // ADI electronic optimisation: the demonstrated settings and the neutral evidence
    // the principal evidence above was optimised from. Null without a refinement pass.
    electronic: f.electronic || null,
    searchTier: f.searchTier,
    symmetryState: f.symmetryState,
    seedDisplacement: f.seedDisplacement,
  });
  const compactFinalists = finalists.map(compact);
  // Keep the downstream optimisation shortlist intact. The recommendation
  // separately records the best practical candidate from completed refinements.
  const practical = refinementResults.filter(f => eligible(f) && isFrontRearArrangement(f) &&
    verifiedFinalist(f, quantity, fingerprint, seatingPositions)).sort(compareRefined);
  // ADI-03: the first practical candidate that QUALIFIES is recommended; a
  // failing top-ranked candidate continues to the next. When none qualifies the
  // best-ranked practical candidate is still pinned so its plan and curve stay
  // visible, but the quantity is reported Not Recommended / Unable to Assess.
  const qualified = selectQualifiedCandidate(practical, f => finalistKey(f, quantity, fingerprint));
  // ADI-02: with no qualifier, pin the best available (least-deviating, fully
  // assessed) practical candidate rather than the top screening rank.
  const target = qualified.target || qualified.bestAvailable || practical[0] || refinementPool.find(isFrontRearArrangement);
  const retained = finalists.some(f => f.id === target?.id);
  // Guide and Layout share preliminary advice from the verified refinements.
  // The original qualification, tuned evidence and commissioning shortlist stay intact.
  const preliminary = preliminaryLayoutAdvice && (qualified.target || qualified.bestAvailable)
    ? selectPreliminaryPlacement(target, practical) : target;
  const preliminaryRetained = finalists.some(f => f.id === preliminary?.id);
  // Primary-led commissioning input: the completed, verified front/rear 32 PPO
  // refinements in their existing practical rank order, BEFORE the five-finalist
  // diversity cut. Compact identity, ordered wall references and the existing
  // provisional qualification fields only; no curves. Memory-only: it is stripped
  // from persisted Stage 1 records. Read by the commissioned recommendation,
  // which filters it to the installed inventory.
  const refinedCandidates = compactRefinedCandidates(practical);
  if (adaptiveSearch) adaptiveSearch.after = summariseBestEvidence({ practical, qualified });
  return {
    adaptiveSearch,
    refinedCandidates,
    recommendationStatus: qualified.status,
    qualificationSummary: { ...qualified.counts, criteriaVersion: QUALIFICATION_CRITERIA_VERSION },
    recommendationId: target?.id ?? null,
    recommendationFinalist: target && !retained ? compact(target) : null,
    ...(preliminaryLayoutAdvice ? {
      preliminaryAdviceVersion: PRELIMINARY_CANCELLATION_VERSION,
      preliminaryRecommendationId: preliminary?.id ?? null,
      ...(preliminary !== target && !preliminaryRetained ? { preliminaryRecommendationFinalist: compact(preliminary) } : {}),
    } : {}),
    quantity,
    status: "complete",
    candidateCount: deduped.length,
    // Unique PHYSICAL arrangements evaluated (permutation-invariant coordinates;
    // different family names for the same cabinet centres count once). This is the
    // figure shown to the dealer; `candidateCount` counts family-named candidates.
    uniqueArrangementCount: physicallyDistinct.length,
    addedCoverageCandidateCount: addedCandidates.length,
    // Candidates excluded before evaluation because SUB3-12 cabinets cannot be
    // built there (outside the room or overlapping). Diagnostic only.
    physicallyInfeasibleCount,
    coarseCandidateCount: coarseResults.length,
    fineCandidateCount: fineResults.length,
    refinementCandidateCount: refinementResults.length,
    rejectedCount: rejected.length,
    familyCoverage,
    finalists: compactFinalists,
    aProhibitionValidation: aProhibitionPass ? "PASS" : "FAIL",
    bEvaluated: false,
    searchTimingMs: round(elapsedMs, 1),
    tiersExhausted: ["coarse", "fine", "refinement"],
    // Diagnostic-only instrumentation (coarse/fine/refinement phase breakdown).
    coarseStats: coarseRun.stats,
    fineStats: fineRun.stats,
    refinementStats,
  };
}

/**
 * Run full Stage 1 search for all quantities (1, 2, 3, 4).
 * Suggested order: 2-sub, 4-sub, 1-sub.
 * @param {object} params
 * @param {object} params.pool - A Stage 1 evaluation pool shared across all
 *   quantities (created once by the Stage 1 worker).
 * @param {number} [params.stage1Concurrency] - Max concurrent evaluations per phase.
 */
export async function runFullStage1Search({
  roomDims,
  rspPosition,
  seatingPositions,
  physicsOptions,
  generationId,
  scopeQuantity = null,
  recommendationQuantities = null,
  pool,
  stage1Concurrency = STAGE1_CONCURRENCY,
  progress = null,
}) {
  const overallStart = performance.now();
  const physics = physicsOptions || DEFAULT_BEST_SUB_LAYOUT_PHYSICS;
  // The three-source quantity is appended, never inserted: the order the existing
  // quantities are searched in is unchanged.
  // A selected-quantity run searches only the installed quantity (all its families
  // and candidates still run). Compare passes no scope and searches every quantity.
  // A cross-quantity recommendation run searches exactly its quantity set
  // (1, 2, 4 — 3 is excluded from this workflow but remains supported elsewhere).
  let quantities;
  if (Array.isArray(recommendationQuantities) && recommendationQuantities.length > 0) {
    quantities = recommendationQuantities.slice().sort((a, b) => a - b);
  } else if ([1, 2, 3, 4].includes(scopeQuantity)) {
    quantities = [scopeQuantity];
  } else {
    quantities = [2, 4, 1, 3];
  }
  const quantityResultKeys = {
    1: "one_sub_result",
    2: "two_sub_result",
    3: "three_sub_result",
    4: "four_sub_result",
  };
  const results = {};
  const sourceStore = createSourceTransferStore(pool);

  for (const quantity of quantities) {
    if (generationId && generationId.cancelled) return null;
    const result = await runStage1SearchForQuantity({
      roomDims,
      rspPosition,
      seatingPositions,
      physicsOptions: physics,
      quantity,
      generationId,
      pool,
      stage1Concurrency,
      sourceStore,
      progress,
      preliminaryLayoutAdvice: Array.isArray(recommendationQuantities) && recommendationQuantities.length > 0,
    });
    if (generationId && generationId.cancelled) return null;
    if (result) results[quantityResultKeys[quantity]] = result;
  }
  progress?.setPhase("finalising");

  const totalMs = performance.now() - overallStart;
  return {
    results,
    totalWallClockMs: round(totalMs, 1),
  };
}