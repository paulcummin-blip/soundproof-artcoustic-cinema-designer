// SEAT-11C: independent front/rear placement, TV front positions and read-only behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { availableLayouts, matchesLayout, nextPick } from '@/components/room/bass/seatingGuide/layoutSelection';
import { preliminaryPlacement } from '@/components/room/bass/seatingGuide/preliminaryPlacement';
import { stage1Installation } from '@/components/room/bass/stage1/stage1Installation';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const roomDims = {widthM: 5.5, lengthM: 7.2, heightM: 2.7};
const screenWidthM = 2; // TV-sized
const seatingPositions = [-0.8, 0, 0.8].map((dx, i) => ({id: `s${i}`, x: 2.75 + dx, y: 4.4, z: 1.2, priority: 'primary'}));
const input = quantity => ({roomDims, screenWidthM, physicsOptions, seatingPositions, quantity,
  rspPosition: {id: 'rsp', __isSyntheticRsp: true, x: 2.75, y: 4.4, z: 1.2}});
const PAIRS = ['corners', 'quarter', 'third'];
const SINGLES = [...PAIRS, 'centre'];
const key = o => `${o.location}/${o.front}/${o.rear}`;
const options = quantity => availableLayouts({...roomDims, screenWidthM}, quantity);

test('four subs: exactly the nine two-front two-rear combinations', () => {
  assert.deepEqual(options(4).map(key).sort(), PAIRS.flatMap(f => PAIRS.map(r => `both/${f}/${r}`)).sort());
});

test('one and two subs offer front, rear and independent split placements, TV included', () => {
  const one = options(1).map(key);
  for (const p of SINGLES) assert.ok(one.includes(`front/${p}/null`) && one.includes(`rear/null/${p}`), p);
  const two = options(2).map(key);
  for (const p of PAIRS) assert.ok(two.includes(`front/${p}/null`) && two.includes(`rear/null/${p}`), p);
  for (const f of SINGLES) for (const r of SINGLES) assert.ok(two.includes(`both/${f}/${r}`), `${f} ${r}`);
});

test('changing one wall keeps the other', () => {
  const current = {location: 'both', front: 'quarter', rear: 'corners'};
  assert.deepEqual(nextPick(options(4), current, 'rear', 'third'), {...current, rear: 'third'});
  assert.deepEqual(nextPick(options(2), {location: 'front', front: 'third', rear: null}, 'location', 'rear'),
    {location: 'rear', front: null, rear: 'third'});
});

async function check(quantity, selection) {
  const before = structuredClone(seatingPositions);
  const plan = await preliminaryPlacement({...input(quantity), selection});
  assert.ok(plan && matchesLayout(plan.layout, selection), `${quantity} ${key(selection)}`);
  assert.equal(plan.sources.length, quantity);
  assert.ok(plan.sources.every(s => Number.isFinite(s.tuning.delayMs)));
  assert.deepEqual(seatingPositions, before);
  return plan;
}

test('all nine four-sub selections place and tune two sources on each wall', async () => {
  const seen = new Set();
  for (const option of options(4)) {
    const plan = await check(4, option);
    assert.equal(plan.sources.filter(s => s.y < 1).length, 2);
    seen.add(JSON.stringify(plan.sources.map(({x, y}) => [x, y])));
  }
  assert.equal(seen.size, 9);
});

test('front quarter with rear corners, and front corners with rear third', async () => {
  for (const [front, rear] of [['quarter', 'corners'], ['corners', 'third']]) {
    const plan = await check(4, {location: 'both', front, rear});
    const inset = list => Math.min(...list.map(s => s.x));
    const xs = {corners: 0.305, quarter: 5.5 * 0.25, third: 5.5 * 0.333};
    assert.ok(Math.abs(inset(plan.sources.filter(s => s.y < 1)) - xs[front]) < 0.05, front);
    assert.ok(Math.abs(inset(plan.sources.filter(s => s.y > 6)) - xs[rear]) < 0.05, rear);
  }
});

test('one front and one rear are independent', async () => {
  const plan = await check(2, {location: 'both', front: 'corners', rear: 'centre'});
  assert.ok(Math.abs(plan.sources.find(s => s.y > 6).x - 2.75) < 0.01);
});

test('the recommendation and the shared installation rule are unchanged', async () => {
  const {accept} = stage1Installation({...roomDims, screenWidthM});
  assert.ok(!accept({sources: [{xNorm: 0, yNorm: 0}, {xNorm: 1, yNorm: 0}]}));
  const recommended = await preliminaryPlacement(input(2));
  assert.ok(recommended.sources.filter(s => s.y < 1).every(s => Math.abs(s.x - 2.75) <= screenWidthM / 2));
});

test('physical checks still apply to chosen layouts', () => {
  assert.deepEqual(availableLayouts({...roomDims, heightM: 0.5}, 2), []);
  assert.ok(!availableLayouts({widthM: 1.3, lengthM: 4, heightM: 2.7}, 4).some(o => o.front === 'third'));
});