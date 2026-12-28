// SEAT-11A: supported combinations, ranking of a chosen layout, and read-only behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { availableLayouts, layoutCandidates, matchesLayout, nextPick } from '@/components/room/bass/seatingGuide/layoutSelection';
import { preliminaryPlacement } from '@/components/room/bass/seatingGuide/preliminaryPlacement';
import { stage1Installation } from '@/components/room/bass/stage1/stage1Installation';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const roomDims = {widthM: 5.5, lengthM: 7.2, heightM: 2.7};
const screenWidthM = 3.5;
const names = list => list.map(o => `${o.location}/${o.placement}`).sort();
const seatingPositions = [-0.8, 0, 0.8].map((dx, i) => ({id: `s${i}`, x: 2.75 + dx, y: 4.4, z: 1.2, priority: 'primary'}));
const input = quantity => ({roomDims, screenWidthM, physicsOptions, seatingPositions, quantity,
  rspPosition: {id: 'rsp', __isSyntheticRsp: true, x: 2.75, y: 4.4, z: 1.2}});

test('available combinations for 1, 2 and 4 subwoofers', () => {
  const dims = {...roomDims, screenWidthM: 5.5};
  const one = names(availableLayouts(dims, 1));
  assert.ok(!one.some(n => n.startsWith('both')));
  for (const wall of ['front', 'rear']) {
    for (const p of ['centre', 'corners', 'quarter', 'third']) assert.ok(one.includes(`${wall}/${p}`), `${wall}/${p}`);
  }
  const two = names(availableLayouts(dims, 2));
  for (const n of ['front/corners', 'front/quarter', 'front/third', 'rear/corners', 'rear/quarter', 'rear/third', 'both/centre']) assert.ok(two.includes(n), n);
  assert.ok(!two.includes('front/centre') && !two.includes('rear/centre'));
  const four = names(availableLayouts(dims, 4));
  for (const n of ['both/corners', 'both/quarter', 'both/third']) assert.ok(four.includes(n), n);
});

test('layouts that fail the installation checks are not offered', () => {
  const narrow = {...roomDims, screenWidthM: 2};
  for (const quantity of [1, 2, 4]) {
    const {accept} = stage1Installation(narrow);
    assert.ok(layoutCandidates(narrow, quantity).every(accept));
  }
  assert.ok(!names(availableLayouts(narrow, 2)).includes('front/corners'));
  assert.deepEqual(availableLayouts({...roomDims, heightM: 0.5}, 2), []);
});

test('the other choice is kept only where supported', () => {
  const options = availableLayouts({...roomDims, screenWidthM}, 2);
  assert.deepEqual(nextPick(options, {location: 'front', placement: 'third'}, 'location', 'rear'), {location: 'rear', placement: 'third'});
  assert.deepEqual(nextPick(options, {location: 'rear', placement: 'third'}, 'location', 'both'), {location: 'both', placement: null});
});

test('chosen layouts move the sources, carry existing tuning and read seats only', async () => {
  const before = structuredClone(seatingPositions);
  for (const quantity of [1, 2, 4]) {
    for (const option of availableLayouts({...roomDims, screenWidthM}, quantity)) {
      const plan = await preliminaryPlacement({...input(quantity), selection: option});
      const label = `${quantity} ${option.location} ${option.placement}`;
      assert.ok(plan && matchesLayout(plan.layout, option), label);
      assert.equal(plan.sources.length, quantity);
      assert.ok(plan.sources.every(s => Number.isFinite(s.tuning.delayMs)));
      for (const s of plan.sources) {
        if (option.location === 'front') assert.ok(s.y < 1, label);
        if (option.location === 'rear') assert.ok(s.y > 6, label);
      }
      // Pairs and quads stay horizontally mirrored.
      if (quantity > 1) assert.ok(Math.abs(plan.sources.reduce((sum, s) => sum + s.x, 0) / quantity - 2.75) < 0.01, label);
    }
  }
  assert.deepEqual(seatingPositions, before);
});

test('selecting the recommended layout ranks to the recommendation', async () => {
  for (const quantity of [1, 2, 4]) {
    const recommended = await preliminaryPlacement(input(quantity));
    if (!recommended?.layout.location || !recommended.layout.placement) continue;
    const chosen = await preliminaryPlacement({...input(quantity), selection: recommended.layout});
    assert.deepEqual(chosen.sources, recommended.sources);
  }
});

test('existing subwoofer heights are used by a chosen layout', async () => {
  const dims = {...roomDims, bottomHeights: {front: 0.45, rear: 0.3}};
  const plan = await preliminaryPlacement({...input(2), roomDims: dims, selection: {location: 'both', placement: 'centre'}});
  const {centre} = stage1Installation(dims);
  assert.deepEqual(plan.sources.map(s => s.z).sort(),
    [centre({xNorm: 0.5, yNorm: 0}).z, centre({xNorm: 0.5, yNorm: 1}).z].sort());
});