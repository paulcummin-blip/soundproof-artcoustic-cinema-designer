// Adaptive Stage 1 placement search: the decision, the bounded candidates and the engine behaviour.
// Run: node --import <alias-loader registration> --test test/stage1-adaptive-search.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ADAPTIVE_BUDGETS,
  ADAPTIVE_LEVEL,
  assessAdaptiveNeed,
  generateAdaptiveCandidates,
  improvesOnBaselineBest,
  selectAdaptiveRefinements,
  adaptiveWaveCount,
} from '@/components/room/bass/stage1/stage1AdaptiveSearch';
import { RECOMMENDATION_STATUS } from '@/components/room/bass/stage1/stage1AcousticQualification';
import { matchesAProhibitedTopology } from '@/components/room/bass/stage1/stage1GeometryValidator';
import { buildPhysicalArrangementFingerprint } from '@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint';
import { isWallReferencePoint } from '@/components/room/bass/stage2/installableWallCentreAuthority';
import { createStage1SearchProgress } from '@/components/room/bass/stage1/stage1SearchProgress';
import { prepareStage1Context, evaluateCandidate } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { runStage1SearchForQuantity } from '@/components/room/bass/stage1/stage1PlacementEngine';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import { STAGE1_PLACEMENT_ALGORITHM_VERSION } from '@/components/room/bass/stage1/stage1Constants';

const ROOM_DIMS = { widthM: 4.4, lengthM: 6, heightM: 2.4 };

const evidence = (status, p19, primary, secondary, failures = []) => ({
  qualification: {
    status,
    failures,
    p19: { deviationDb: p19 },
    p20: { primary: { worstDb: primary }, secondary: { worstDb: secondary } },
  },
  screening: { primarySevereProblemCount: 0 },
});
const practical = (...cands) => cands.map((c, i) => ({ id: `c${i}`, familyId: 'F', sources: [{ xNorm: 0.3, yNorm: 0 }], ...c }));

// ── The decision ────────────────────────────────────────────────────────

test('good results end the search: a recommended arrangement with margin triggers nothing', () => {
  const list = practical(evidence('qualifies', 2, 1.5, 2), evidence('qualifies', 2.4, 1.8, 2.2), evidence('qualifies', 2.9, 2, 2.4));
  const need = assessAdaptiveNeed({ practical: list, qualified: { status: RECOMMENDATION_STATUS.RECOMMENDED, target: list[0] } });
  assert.equal(need.level, ADAPTIVE_LEVEL.NONE);
  assert.deepEqual(need.reasons, []);
});

test('no arrangement meeting the criteria is a strong need, and names what failed', () => {
  const failures = [{ group: 'primary', parameter: 'P20' }, { group: 'secondary', parameter: 'P20' }];
  const list = practical(evidence('does_not_qualify', 7, 7, 9, failures));
  const need = assessAdaptiveNeed({ practical: list, qualified: { status: RECOMMENDATION_STATUS.NOT_RECOMMENDED, bestAvailable: list[0] } });
  assert.equal(need.level, ADAPTIVE_LEVEL.STRONG);
  assert.ok(need.reasons.includes('no-arrangement-meets-criteria'));
  assert.ok(need.reasons.includes('primary-response-quality'));
  assert.ok(need.reasons.includes('seating-consistency'));
});

test('a qualifying arrangement with little seating margin, a broad Primary cancellation, or widely differing candidates is a moderate need', () => {
  const marginal = practical(evidence('qualifies', 2, 5.5, 3));
  assert.equal(assessAdaptiveNeed({ practical: marginal, qualified: { status: 'recommended', target: marginal[0] } }).level, ADAPTIVE_LEVEL.MODERATE);

  const cancel = practical({ ...evidence('qualifies', 2, 1, 1), screening: { primarySevereProblemCount: 1 } });
  const cancelNeed = assessAdaptiveNeed({ practical: cancel, qualified: { status: 'recommended', target: cancel[0] } });
  assert.equal(cancelNeed.level, ADAPTIVE_LEVEL.MODERATE);
  assert.ok(cancelNeed.reasons.includes('broad-primary-cancellation'));

  const spread = practical(evidence('qualifies', 1.5, 1, 1), evidence('qualifies', 3, 2, 2), evidence('qualifies', 5.5, 2, 2));
  const spreadNeed = assessAdaptiveNeed({ practical: spread, qualified: { status: 'recommended', target: spread[0] } });
  assert.equal(spreadNeed.level, ADAPTIVE_LEVEL.MODERATE);
  assert.ok(spreadNeed.reasons.includes('promising-arrangements-differ'));
});

test('incomplete evidence or nothing assessed never expands the search', () => {
  assert.equal(assessAdaptiveNeed({ practical: [], qualified: { status: 'unable' } }).level, ADAPTIVE_LEVEL.NONE);
  const list = practical(evidence('unable', 9, 9, 9));
  assert.equal(assessAdaptiveNeed({ practical: list, qualified: { status: RECOMMENDATION_STATUS.UNABLE } }).level, ADAPTIVE_LEVEL.NONE);
});

test('room size and quantity are not inputs to the decision', () => {
  const list = practical(evidence('qualifies', 2, 1.5, 2));
  const a = assessAdaptiveNeed({ practical: list, qualified: { status: 'recommended', target: list[0] }, roomDims: { widthM: 12, lengthM: 20 }, quantity: 4 });
  assert.equal(a.level, ADAPTIVE_LEVEL.NONE);
});

test('a meaningful gain is a real, refined improvement', () => {
  const best = evidence('does_not_qualify', 6.8, 6.8, 2);
  assert.equal(improvesOnBaselineBest(evidence('does_not_qualify', 6.7, 6.7, 2), best), false, '0.1 dB is not meaningful');
  assert.equal(improvesOnBaselineBest(evidence('does_not_qualify', 6.4, 6.4, 2), best), true);
  assert.equal(improvesOnBaselineBest(evidence('qualifies', 5.9, 5.9, 2), best), true, 'qualifying where the best did not');
  assert.equal(improvesOnBaselineBest(evidence('does_not_qualify', 6.8, 6.0, 2), best), true, 'Primary gain with the worst not worse');
  assert.equal(improvesOnBaselineBest({ qualification: null }, best), false);
});

// ── Bounded, distinct, buildable candidates ─────────────────────────────

const pairSeed = { id: 's', familyId: 'RP22_C', symmetryState: 'symmetric', sources: [{ xNorm: 0.3, yNorm: 0 }, { xNorm: 0.7, yNorm: 0 }] };

test('candidates sit on walls, stay in range, are distinct, buildable and never the A layout', () => {
  const known = new Set([buildPhysicalArrangementFingerprint(pairSeed)]);
  const { candidates } = generateAdaptiveCandidates({ level: ADAPTIVE_LEVEL.STRONG, wave: 0, seeds: [pairSeed], known, roomDims: ROOM_DIMS });
  assert.ok(candidates.length > 0);
  const fps = candidates.map(buildPhysicalArrangementFingerprint);
  assert.equal(new Set(fps).size, fps.length, 'no duplicates');
  assert.ok(!fps.some((fp) => known.has(fp)), 'nothing already evaluated is proposed again');
  for (const c of candidates) {
    assert.ok(c.sources.every((s) => isWallReferencePoint(s.xNorm, s.yNorm)));
    assert.ok(c.sources.every((s) => s.xNorm >= 0.05 - 1e-9 && s.xNorm <= 0.95 + 1e-9));
    assert.equal(matchesAProhibitedTopology(c.sources).isA, false);
  }
  assert.ok(candidates.length <= ADAPTIVE_BUDGETS[ADAPTIVE_LEVEL.STRONG].waves[0].maxCandidates);
});

test('mirrored pairs move symmetrically first; single-source moves are marked asymmetric', () => {
  const { candidates } = generateAdaptiveCandidates({ level: ADAPTIVE_LEVEL.STRONG, wave: 0, seeds: [pairSeed], known: new Set(), roomDims: ROOM_DIMS });
  const symmetric = candidates.filter((c) => c.symmetryState === 'symmetric');
  assert.ok(symmetric.length > 0);
  for (const c of symmetric) assert.ok(Math.abs(c.sources[0].xNorm + c.sources[1].xNorm - 1) < 1e-6);
  assert.ok(candidates.some((c) => c.symmetryState === 'asymmetric'));
  assert.equal(candidates[0].symmetryState, 'symmetric', 'symmetry-preserving moves are tried first');
});

test('layouts the cabinets cannot be built to are removed before the budget is spent', () => {
  const narrow = { widthM: 1.4, lengthM: 6, heightM: 2.4 };
  const near = { id: 'n', familyId: 'RP22_C', symmetryState: 'symmetric', sources: [{ xNorm: 0.3, yNorm: 0 }, { xNorm: 0.7, yNorm: 0 }] };
  const out = generateAdaptiveCandidates({ level: ADAPTIVE_LEVEL.STRONG, wave: 0, seeds: [near], known: new Set(), roomDims: narrow });
  assert.ok(out.infeasibleCount > 0);
});

test('the search is bounded: no level, wave or seed count can exceed its budget', () => {
  assert.equal(generateAdaptiveCandidates({ level: ADAPTIVE_LEVEL.NONE, seeds: [pairSeed], known: new Set(), roomDims: ROOM_DIMS }).candidates.length, 0);
  assert.equal(adaptiveWaveCount(ADAPTIVE_LEVEL.NONE), 0);
  for (const level of [ADAPTIVE_LEVEL.MODERATE, ADAPTIVE_LEVEL.STRONG]) {
    const budget = ADAPTIVE_BUDGETS[level];
    for (let wave = 0; wave < budget.waves.length; wave += 1) {
      const many = Array.from({ length: 12 }, (_, i) => ({ ...pairSeed, id: `s${i}`, sources: [{ xNorm: 0.2 + i * 0.02, yNorm: 0 }, { xNorm: 0.8 - i * 0.02, yNorm: 0 }] }));
      const { candidates } = generateAdaptiveCandidates({ level, wave, seeds: many, known: new Set(), roomDims: ROOM_DIMS });
      assert.ok(candidates.length <= budget.waves[wave].maxCandidates);
    }
  }
});

test('only arrangements that would rank inside the existing refinement pool are refined, within the slots', () => {
  const rank = (id, v) => ({ id, v });
  const compare = (a, b) => a.v - b.v;
  const existing = [rank('e1', 1), rank('e2', 2), rank('e3', 3)];
  const adaptive = [rank('a1', 0.5), rank('a2', 2.5), rank('a3', 9), rank('a4', 10)];
  const picked = selectAdaptiveRefinements({ existingFrontRear: existing, adaptiveFrontRear: adaptive, compare, poolSize: 5, slots: 2 });
  assert.deepEqual(picked.map((c) => c.id), ['a1', 'a2']);
  assert.deepEqual(selectAdaptiveRefinements({ existingFrontRear: existing, adaptiveFrontRear: adaptive, compare, poolSize: 5, slots: 0 }), []);
});

// ── The engine ──────────────────────────────────────────────────────────

const seats = [1, 2, 3].map((n) => ({ id: `s${n}`, x: 1.0 * n, y: 3.36, z: 1.2, earHeightM: 1.2, priority: 'primary', rowNumber: 1 }));
const room = { widthM: 4, lengthM: 6, heightM: 2.6 };
const rsp = { x: 2, y: 3.36, z: 1.2 };

function harness(quantity) {
  const physicsOptions = DEFAULT_BEST_SUB_LAYOUT_PHYSICS;
  const ctx = prepareStage1Context({ roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions });
  const pool = { evaluate: async (c, o) => evaluateCandidate(c, ctx, o) };
  return { roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions, quantity, generationId: null, pool };
}

test('algorithm identity records the adaptive search', () => {
  assert.equal(STAGE1_PLACEMENT_ALGORITHM_VERSION, 'stage1-placement-v13-lateral-recommendations');
});

test('engine: a challenging room explores more, counts every distinct evaluation, and reports its phases', async () => {
  const base = await runStage1SearchForQuantity({ ...harness(1), adaptive: false });
  const phases = [];
  const progress = createStage1SearchProgress({ emit: (d) => phases.push(d.phase), intervalMs: 0 });
  const next = await runStage1SearchForQuantity({ ...harness(1), progress });

  assert.equal(base.adaptiveSearch, null);
  assert.equal(next.adaptiveSearch.level, ADAPTIVE_LEVEL.STRONG);
  assert.ok(next.adaptiveSearch.evaluatedCount > 0);
  assert.ok(next.adaptiveSearch.evaluatedCount <= ADAPTIVE_BUDGETS[ADAPTIVE_LEVEL.STRONG].waves.reduce((n, w) => n + w.maxCandidates, 0));
  assert.ok(next.adaptiveSearch.refinedCount <= ADAPTIVE_BUDGETS[ADAPTIVE_LEVEL.STRONG].refineSlots);
  assert.ok(next.uniqueArrangementCount > base.uniqueArrangementCount);
  // The dealer-facing count is exactly the number of distinct arrangements evaluated.
  assert.equal(progress.snapshot().evaluatedCount, next.uniqueArrangementCount);
  assert.ok(phases.includes('evaluating') && phases.includes('exploring') && phases.includes('refining'));
  // The additional search can only add evidence: it never makes the best evidence worse.
  const { before, after } = next.adaptiveSearch;
  assert.ok(after.main <= before.main + 1e-9);
});

test('engine: a straightforward design is left exactly as the baseline search leaves it', async () => {
  const base = await runStage1SearchForQuantity({ ...harness(2), adaptive: false });
  const phases = [];
  const progress = createStage1SearchProgress({ emit: (d) => phases.push(d.phase), intervalMs: 0 });
  const next = await runStage1SearchForQuantity({ ...harness(2), progress });
  assert.equal(next.adaptiveSearch.level, ADAPTIVE_LEVEL.NONE);
  assert.equal(next.adaptiveSearch.evaluatedCount, 0);
  assert.equal(next.uniqueArrangementCount, base.uniqueArrangementCount);
  assert.deepEqual(next.finalists.map((f) => f.id), base.finalists.map((f) => f.id));
  assert.ok(!phases.includes('exploring'));
});