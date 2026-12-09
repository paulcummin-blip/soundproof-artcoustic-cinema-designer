// Isolated in-memory Stage 1 placement-search benchmark.
// - Uses the PRODUCTION acoustic evaluation, screening, ranking, qualification,
//   physical-arrangement de-duplication, wall filter, refinement-pool selection
//   and recommendation selection, unchanged.
// - Arm A runs the real production engine (and a replica pipeline that is
//   checked against it). Arms B and C use the replica pipeline with a different
//   candidate set only.
// - Reads only a /tmp fixture. Writes only a /tmp result file.
import fs from "node:fs";
import { performance } from "node:perf_hooks";

import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { runStage1SearchForQuantity } from "@/components/room/bass/stage1/stage1PlacementEngine";
import { generateStage1Candidates, generateFineCandidates } from "@/components/room/bass/stage1/stage1CandidateGenerator";
import { compareScreeningResults } from "@/components/room/bass/stage1/stage1Screening";
import { FAMILY_IDS } from "@/components/room/bass/stage1/stage1FamilyRegistry";
import { dedupeByPhysicalArrangement, buildPhysicalArrangementFingerprint } from "@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint";
import { isWallReferencePoint } from "@/components/room/bass/stage2/installableWallCentreAuthority";
import { verifiedFinalist, finalistKey } from "@/components/room/bass/stage1/stage1FinalistEvidence";
import {
  selectQualifiedCandidate, bestAvailableScore, compareBestAvailable,
} from "@/components/room/bass/stage1/stage1AcousticQualification";
import {
  STAGE1_REFINEMENT_POOL_SIZE, STAGE1_REFINEMENT_SIDE_WALL_SUB_CAP, STAGE1_REFINEMENT_POINTS_PER_OCTAVE,
} from "@/components/room/bass/stage1/stage1Constants";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import { extendedCandidates, localNeighbours } from "./extendedCandidates.mjs";

const [, , roomKey, quantitiesArg, outPath, armsArg] = process.argv;
const quantities = (quantitiesArg || "1,2,4").split(",").map(Number);
const arms = (armsArg || "A,B,C").split(",");
const raw = JSON.parse(fs.readFileSync("/tmp/bench_rooms_raw.json", "utf8"))[roomKey];
if (!raw) throw new Error(`unknown room ${roomKey}`);

// ── Room fixture (identical for every arm) ───────────────────────────────
const roomDims = { widthM: raw.roomDims.widthM, lengthM: raw.roomDims.lengthM, heightM: raw.roomDims.heightM };
const seatingPositions = raw.seats.map((s) => ({
  id: s.id, x: s.x, y: s.y, z: s.z ?? 1.2, priority: s.priority, earHeightM: s.z ?? 1.2, rowNumber: s.rowNumber,
}));
const meanY = seatingPositions.reduce((a, s) => a + s.y, 0) / seatingPositions.length;
const rspPosition = { x: roomDims.widthM / 2, y: meanY, z: 1.2 };
const physicsOptions = DEFAULT_BEST_SUB_LAYOUT_PHYSICS;
const ctx = prepareStage1Context({ roomDims, rspPosition, seatingPositions, physicsOptions });

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const isFrontRear = (c) => c.sources.length > 0 && c.sources.every((s) => s.yNorm <= 0 || s.yNorm >= 1);
const isSideOnly = (s) => (s.xNorm <= 0 || s.xNorm >= 1) && !(s.yNorm <= 0 || s.yNorm >= 1);

// Replica of the engine's (non-exported) refinement-pool selection.
function selectRefinementPool(ranked) {
  const pool = [];
  let side = 0;
  for (const c of ranked) {
    if (pool.length >= STAGE1_REFINEMENT_POOL_SIZE) break;
    const isSide = c.sources.some(isSideOnly);
    if (isSide && side >= STAGE1_REFINEMENT_SIDE_WALL_SUB_CAP) continue;
    pool.push(c);
    if (isSide) side += 1;
  }
  if (pool.length < STAGE1_REFINEMENT_POOL_SIZE) {
    for (const c of ranked) {
      if (pool.length >= STAGE1_REFINEMENT_POOL_SIZE) break;
      if (!pool.includes(c)) pool.push(c);
    }
  }
  return pool;
}
const extractBestParam = (c) => {
  const s = c.sources?.[0];
  return s ? (s.xNorm < 0.5 ? s.xNorm : 1 - s.xNorm) : 0.25;
};
const PARAM_FAMILIES = [
  FAMILY_IDS.C_FRONT_PAIR, FAMILY_IDS.FRONT_THIRD_PAIR, FAMILY_IDS.REAR_QUARTER_PAIR,
  FAMILY_IDS.REAR_THIRD_PAIR, FAMILY_IDS.RP22_C, FAMILY_IDS.FOUR_THIRD_PAIRS, FAMILY_IDS.RP22_D,
];

/** Pipeline identical to the production engine after candidate generation. */
function runPipeline(arm, quantity) {
  const useExtended = arm.startsWith("B");
  const useLocal = arm.startsWith("C");
  const unionPool = arm.endsWith("U");
  const t0 = performance.now();
  let evals8 = 0;
  let evals32 = 0;
  const evalDisc = (c) => { evals8 += 1; return evaluateCandidate(c, ctx); };
  const evalRef = (c) => {
    evals32 += 1;
    const discovery = c.screening ? { ...c.screening } : null;
    const r = evaluateCandidate(c, ctx, { pointsPerOctave: STAGE1_REFINEMENT_POINTS_PER_OCTAVE, returnResponseEvidence: true });
    if (r) r.discoveryScreening = discovery;
    return r;
  };

  // Coarse set
  const base = generateStage1Candidates(quantity).candidates;
  let coarse = base;
  let generatedExtra = 0;
  if (useExtended) {
    const have = new Set(base.map(buildPhysicalArrangementFingerprint));
    const extra = [];
    for (const c of extendedCandidates(quantity, { sameWallQuads: arm !== "B2U" })) {
      const fp = buildPhysicalArrangementFingerprint(c);
      if (have.has(fp)) continue;
      have.add(fp);
      extra.push(c);
    }
    generatedExtra = extra.length;
    coarse = [...base, ...extra];
  }
  const coarseResults = coarse.map(evalDisc).filter(Boolean);
  coarseResults.sort(compareScreeningResults);

  // Fine search of the parameterised families (production behaviour, all arms)
  const fineJobs = [];
  for (const familyId of PARAM_FAMILIES) {
    const best = coarseResults.find((r) => r.familyId === familyId);
    if (!best) continue;
    for (const c of generateFineCandidates(familyId, extractBestParam(best))) {
      if (coarseResults.some((r) => r.id === c.id)) continue;
      fineJobs.push(c);
    }
  }
  const fineResults = fineJobs.map(evalDisc).filter(Boolean);

  // Arm C: independent per-source local refinement of the best arrangements.
  let localResults = [];
  if (useLocal) {
    const evaluatedIds = new Set([...coarseResults, ...fineResults].map((r) => r.id));
    const wallPractical = (list) => dedupeByPhysicalArrangement([...list].sort(compareScreeningResults))
      .filter((c) => c.sources.every((s) => isWallReferencePoint(s.xNorm, s.yNorm)) && isFrontRear(c));
    let pool = [...coarseResults, ...fineResults];
    for (const [round_, seedCount] of [[1, 5], [2, 3]]) {
      const seeds = wallPractical(pool).slice(0, seedCount);
      const fresh = [];
      for (const seed of seeds) {
        for (const n of localNeighbours(seed)) {
          if (evaluatedIds.has(n.id)) continue;
          evaluatedIds.add(n.id);
          fresh.push(n);
        }
      }
      const out = fresh.map(evalDisc).filter(Boolean);
      localResults = localResults.concat(out);
      pool = pool.concat(out);
      void round_;
    }
  }

  const allResults = [...coarseResults, ...fineResults, ...localResults];
  const byId = new Map();
  for (const r of allResults) byId.set(r.id, r);
  const deduped = Array.from(byId.values()).sort(compareScreeningResults);
  const physicallyDistinct = dedupeByPhysicalArrangement(deduped);
  const wallOnly = physicallyDistinct.filter((c) => c.sources.every((s) => isWallReferencePoint(s.xNorm, s.yNorm)));
  const refinementPool = selectRefinementPool(wallOnly);
  if (unionPool) {
    // Sensitivity only: also refine the pool the existing search would have refined,
    // so the extended arm can never lose an arrangement the existing search finds.
    const baseIds = new Set(base.map((c) => c.id));
    const prodOnly = [...coarseResults.filter((r) => baseIds.has(r.id)), ...fineResults];
    const prodRanked = dedupeByPhysicalArrangement(prodOnly.sort(compareScreeningResults))
      .filter((c) => c.sources.every((s) => isWallReferencePoint(s.xNorm, s.yNorm)));
    const have = new Set(refinementPool.map(buildPhysicalArrangementFingerprint));
    for (const c of selectRefinementPool(prodRanked)) {
      const fp = buildPhysicalArrangementFingerprint(c);
      if (!have.has(fp)) { have.add(fp); refinementPool.push(c); }
    }
  }
  const refinementResults = refinementPool.map(evalRef).filter(Boolean);

  const fingerprint = ctx.fingerprint;
  const practical = refinementResults
    .filter((f) => isFrontRear(f) && verifiedFinalist(f, quantity, fingerprint, seatingPositions))
    .sort(compareScreeningResults);
  const qualified = selectQualifiedCandidate(practical, (f) => finalistKey(f, quantity, fingerprint));
  const target = qualified.target || qualified.bestAvailable || practical[0] || null;
  const elapsedMs = performance.now() - t0;

  const describe = (c) => {
    const q = c?.qualification;
    if (!q) return null;
    const score = bestAvailableScore(q);
    return {
      id: c.id,
      sources: c.sources.map((s) => [s.xNorm, s.yNorm]),
      status: q.status,
      p19Db: round(q.p19?.deviationDb),
      p20PrimaryDb: round(q.p20?.primary?.worstDb),
      p20SecondaryDb: round(q.p20?.secondary?.worstDb),
      score: score ? { main: round(score.main), primary: round(score.primary), secondary: round(score.secondary) } : null,
      failures: (q.failures || []).length,
    };
  };
  const bestOf = (list) => {
    let best = null;
    let bestScore = null;
    for (const c of list) {
      const s = bestAvailableScore(c.qualification);
      if (s && (!bestScore || compareBestAvailable(s, bestScore) < 0)) { best = c; bestScore = s; }
    }
    return best;
  };
  return {
    arm, quantity,
    generated: coarse.length + fineJobs.length,
    generatedExtra,
    evaluated8ppo: evals8,
    evaluated32ppo: evals32,
    refined: refinementResults.length,
    uniquePhysicalEvaluated: new Set(allResults.map(buildPhysicalArrangementFingerprint)).size,
    idDistinctEvaluated: deduped.length,
    physicalDuplicatesInIdCount: deduped.length - physicallyDistinct.length,
    localEvaluated: localResults.length,
    refinementPool: refinementPool.length,
    practicalAssessed: practical.length,
    practicalQualifying: qualified.counts.qualified,
    recommendationStatus: qualified.status,
    recommended: describe(target),
    bestPracticalByAcousticScore: describe(bestOf(practical)),
    bestAnyWallByAcousticScore: describe(bestOf(refinementResults)),
    elapsedMs: Math.round(elapsedMs),
    _internal: { candidateCountEngineEquivalent: deduped.length, recommendationId: target?.id ?? null },
  };
}

async function runProduction(quantity) {
  const pool = { evaluate: async (c, o) => evaluateCandidate(c, ctx, o) };
  const t0 = performance.now();
  const res = await runStage1SearchForQuantity({
    roomDims, rspPosition, seatingPositions, physicsOptions, quantity, generationId: null, pool,
  });
  return {
    elapsedMs: Math.round(performance.now() - t0),
    candidateCount: res.candidateCount, coarse: res.coarseCandidateCount, fine: res.fineCandidateCount,
    refinement: res.refinementCandidateCount, status: res.recommendationStatus, recommendationId: res.recommendationId,
  };
}

const emit = (obj) => fs.appendFileSync(outPath, JSON.stringify({ room: roomKey, roomDims, seats: seatingPositions.length, ...obj }) + "\n");
for (const quantity of quantities) {
  let production = null;
  if (arms.includes("A")) {
    production = await runProduction(quantity);
    emit({ kind: "production-engine", quantity, ...production });
  }
  for (const arm of arms) {
    const result = runPipeline(arm, quantity);
    if (arm === "A" && production) {
      result.replicaMatchesProduction =
        result._internal.candidateCountEngineEquivalent === production.candidateCount &&
        result._internal.recommendationId === production.recommendationId &&
        result.recommendationStatus === production.status &&
        result.refined === production.refinement;
    }
    emit({ kind: "arm", ...result });
  }
}
emit({ kind: "done" });