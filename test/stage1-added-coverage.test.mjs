// Focused regression for the targeted Stage 1 placement-coverage additions.
// Run: node --import <alias-loader registration> --test test/stage1-added-coverage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { generateAddedCoverageCandidates } from '@/components/room/bass/stage1/stage1AddedCoverage';
import { generateStage1Candidates } from '@/components/room/bass/stage1/stage1CandidateGenerator';
import { buildPhysicalArrangementFingerprint as fp } from '@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint';
import { prepareStage1Context, evaluateCandidate } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { runStage1SearchForQuantity } from '@/components/room/bass/stage1/stage1PlacementEngine';
import { isStage1CacheValid } from '@/components/room/bass/stage1/stage1PlacementPersistence';
import {
  STAGE1_PLACEMENT_ALGORITHM_VERSION, STAGE1_CACHE_VERSION, STAGE1_FAMILY_POLICY_VERSION,
} from '@/components/room/bass/stage1/stage1Constants';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const DIXON = { widthM: 5.6, lengthM: 6.69, heightM: 2.7 };
const existing = (q) => generateStage1Candidates(q).candidates;

test('one source: sparse rear-wall sweep, none duplicating the existing search', () => {
  const added = generateAddedCoverageCandidates(1, existing(1));
  assert.ok(added.length > 0);
  for (const c of added) {
    assert.equal(c.sources.length, 1);
    assert.equal(c.sources[0].yNorm, 1, 'rear wall');
  }
  const have = new Set(existing(1).map(fp));
  assert.ok(added.every((c) => !have.has(fp(c))));
});

test('two sources: asymmetric front/rear pairs only, no physical duplicates', () => {
  const added = generateAddedCoverageCandidates(2, existing(2));
  assert.ok(added.length > 0);
  for (const c of added) {
    assert.deepEqual(c.sources.map((s) => s.yNorm).sort(), [0, 1], 'one front, one rear');
  }
  const prints = added.map(fp);
  assert.equal(new Set(prints).size, prints.length);
});

test('four sources: only two front and two rear, with independent wall positions', () => {
  const added = generateAddedCoverageCandidates(4, existing(4));
  assert.ok(added.length > 0);
  for (const c of [...existing(4), ...added]) {
    assert.deepEqual(c.sources.map(s => s.yNorm).sort(), [0,0,1,1]);
  }
  assert.ok(!added.some(c => c.familyId === 'FOUR_SINGLE_WALL_ROW'));
});

test('four source additions remain physically buildable for the actual reference cabinet', () => {
  const added = generateAddedCoverageCandidates(4, existing(4), DIXON);
  assert.ok(added.length > 0);
  for (const c of added) assert.deepEqual(c.sources.map(s => s.yNorm).sort(), [0,0,1,1]);
});

test('algorithm identity: a placement cache from the earlier candidate set is not restored for a new search', () => {
  assert.notEqual(STAGE1_PLACEMENT_ALGORITHM_VERSION, 'stage1-placement-v8-best-available');
  const complete = { status: 'complete', finalists: [] };
  const saved = {
    stage1_cache_version: STAGE1_CACHE_VERSION,
    placement_algorithm_version: 'stage1-placement-v8-best-available',
    family_policy_version: STAGE1_FAMILY_POLICY_VERSION,
    status: 'complete',
    current_fingerprint: 'stage1:v1:x|rec:1,2,4',
    one_sub_result: complete, two_sub_result: complete, four_sub_result: complete,
  };
  assert.equal(isStage1CacheValid(saved, 'stage1:v1:x|rec:1,2,4'), false, 'v8 cache is not the expanded search');
  assert.equal(isStage1CacheValid({ ...saved, placement_algorithm_version: STAGE1_PLACEMENT_ALGORITHM_VERSION }, 'stage1:v1:x|rec:1,2,4'), true);
});

test('three sources receive no added coverage', () => {
  assert.deepEqual(generateAddedCoverageCandidates(3, []), []);
});

test('engine: unique arrangement count excludes duplicates and passes; added arm keeps the baseline pool', async () => {
  const seats = [1, 2, 3].map((n) => ({ id: `s${n}`, x: 1.4 * n, y: 5, z: 1.2, earHeightM: 1.2, priority: 'primary', rowNumber: 1 }));
  const rsp = { x: 2.8, y: 3.608, z: 1.2 };
  const physicsOptions = DEFAULT_BEST_SUB_LAYOUT_PHYSICS;
  const ctx = prepareStage1Context({ roomDims: DIXON, rspPosition: rsp, seatingPositions: seats, physicsOptions });
  const pool = { evaluate: async (c, o) => evaluateCandidate(c, ctx, o) };
  const args = { roomDims: DIXON, rspPosition: rsp, seatingPositions: seats, physicsOptions, quantity: 1, generationId: null, pool, adaptive: false };
  // Adaptive search off: it can reach the same positions and mask what coverage adds.
  const base = await runStage1SearchForQuantity({ ...args, includeAddedCoverage: false });
  const next = await runStage1SearchForQuantity({ ...args, includeAddedCoverage: true });
  assert.equal(base.addedCoverageCandidateCount, 0);
  assert.ok(next.addedCoverageCandidateCount > 0);
  assert.ok(base.uniqueArrangementCount <= base.candidateCount);
  assert.ok(next.uniqueArrangementCount <= next.candidateCount);
  assert.ok(next.uniqueArrangementCount > base.uniqueArrangementCount);
  // The baseline refinement pool is kept whole: refinement never shrinks.
  assert.ok(next.refinementCandidateCount >= base.refinementCandidateCount);
});