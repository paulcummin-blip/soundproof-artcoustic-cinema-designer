// Live Stage 1 search progress: the count is real, distinct, throttled and observational.
// Run: node --import <alias-loader registration> --test test/stage1-search-progress.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { createStage1SearchProgress } from '@/components/room/bass/stage1/stage1SearchProgress';
import { prepareStage1Context, evaluateCandidate } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { runStage1SearchForQuantity } from '@/components/room/bass/stage1/stage1PlacementEngine';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const arrangement = (x, y = 0) => ({ sources: [{ xNorm: x, yNorm: y }] });

test('counts distinct completed arrangements only', () => {
  const events = [];
  const p = createStage1SearchProgress({ emit: (d) => events.push(d), intervalMs: 0 });
  p.record(1, arrangement(0.2));
  p.record(1, arrangement(0.2)); // same physical arrangement
  p.record(1, null); // failed evaluation
  p.record(1, arrangement(0.3));
  assert.equal(p.snapshot().evaluatedCount, 2);
  assert.equal(events.at(-1).evaluatedCount, 2);
});

test('throttles updates without timers, and a phase change always reports the exact count', () => {
  const events = [];
  let t = 0;
  const p = createStage1SearchProgress({ emit: (d) => events.push(d), intervalMs: 250, now: () => t });
  p.setPhase('evaluating');
  for (let i = 1; i <= 50; i += 1) { t += 1; p.record(1, arrangement(i / 100)); }
  assert.ok(events.length < 5, 'burst of completions is not reported one by one');
  p.setPhase('refining');
  assert.equal(events.at(-1).evaluatedCount, 50);
  assert.equal(events.at(-1).phase, 'refining');
});

test('engine: reported count equals the arrangement count stated to the dealer; results unchanged', async () => {
  const room = { widthM: 5.6, lengthM: 6.69, heightM: 2.7 };
  const seats = [1, 2, 3].map((n) => ({ id: `s${n}`, x: 1.4 * n, y: 5, z: 1.2, earHeightM: 1.2, priority: 'primary', rowNumber: 1 }));
  const rsp = { x: 2.8, y: 3.608, z: 1.2 };
  const physicsOptions = DEFAULT_BEST_SUB_LAYOUT_PHYSICS;
  const ctx = prepareStage1Context({ roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions });
  const pool = { evaluate: async (c, o) => evaluateCandidate(c, ctx, o) };
  const args = { roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions, quantity: 1, generationId: null, pool };

  const phases = [];
  const progress = createStage1SearchProgress({ emit: (d) => phases.push(d.phase), intervalMs: 0 });
  const withProgress = await runStage1SearchForQuantity({ ...args, progress });
  const plain = await runStage1SearchForQuantity({ ...args });

  assert.equal(progress.snapshot().evaluatedCount, withProgress.uniqueArrangementCount);
  assert.equal(withProgress.uniqueArrangementCount, plain.uniqueArrangementCount);
  assert.deepEqual(withProgress.finalists.map((f) => f.id), plain.finalists.map((f) => f.id));
  assert.ok(phases.includes('evaluating') && phases.includes('refining'));
});