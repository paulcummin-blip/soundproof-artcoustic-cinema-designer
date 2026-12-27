// SEAT-10B: standard preliminary arrangements and shared-transfer reuse. Synthetic room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { standardArrangements } from '@/components/room/bass/seatingGuide/standardArrangements';
import { preliminaryPlacement } from '@/components/room/bass/seatingGuide/preliminaryPlacement';
import { generateStage1Candidates } from '@/components/room/bass/stage1/stage1CandidateGenerator';
import { buildPhysicalArrangementFingerprint as fp } from '@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const arrangement = points => fp({sources: points.map(([xNorm, yNorm]) => ({xNorm, yNorm}))});
const required = {
  1: [0, 1].flatMap(y => [0, 0.25, 0.333, 0.5, 0.667, 0.75, 1].map(x => [[x, y]])),
  2: [...[0, 1].flatMap(y => [0, 0.25, 0.333].map(t => [[t, y], [1 - t, y]])), [[0.5, 0], [0.5, 1]]],
  4: [0, 0.25, 0.333].map(t => [[t, 0], [1 - t, 0], [t, 1], [1 - t, 1]]),
};

test('every standard arrangement is offered once, beside the existing candidates', () => {
  for (const q of [1, 2, 4]) {
    const {candidates} = generateStage1Candidates(q);
    const all = [...candidates, ...standardArrangements(q, candidates)].map(fp);
    assert.equal(new Set(standardArrangements(q).map(fp)).size, required[q].length);
    for (const points of required[q]) assert.ok(all.includes(arrangement(points)), `${q}: ${JSON.stringify(points)}`);
    const added = standardArrangements(q, candidates).map(fp);
    assert.ok(added.every(key => !candidates.map(fp).includes(key)));
  }
});

test('transfers shared between quantities give the same result as separate searches', async () => {
  const input = {roomDims: {widthM: 5, lengthM: 6, heightM: 2.4}, screenWidthM: 2.54, physicsOptions,
    seatingPositions: [-1, 0, 1].map((i, n) => ({id: `s${n}`, x: 2.5 + i * 0.8, y: 3.5, z: 1.2, priority: 'primary'})),
    rspPosition: {id: 'rsp', __isSyntheticRsp: true, x: 2.5, y: 3.5, z: 1.2}};
  const before = structuredClone(input);
  const transfers = new Map();
  const strip = plan => ({sources: plan.sources, status: plan.status});
  let turns = 0;
  for (const quantity of [2, 1, 4]) {
    const shared = await preliminaryPlacement({...input, quantity}, {transfers, turn: async () => { turns += 1; }});
    assert.deepEqual(strip(shared), strip(await preliminaryPlacement({...input, quantity})));
  }
  assert.ok(turns > 0 && transfers.size > 0);
  assert.deepEqual(input, before);
});
