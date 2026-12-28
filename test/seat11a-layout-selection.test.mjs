// SEAT-11A/11C/12A: supported combinations, ranking of a chosen layout, and read-only behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { availableLayouts, matchesLayout, nextPick } from '@/components/room/bass/seatingGuide/layoutSelection';
import { preliminaryPlacement } from '@/components/room/bass/seatingGuide/preliminaryPlacement';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const roomDims = {widthM: 5.5, lengthM: 7.2, heightM: 2.7};
const screenWidthM = 3.5;
const names = list => list.map(o => `${o.location}/${o.front}/${o.rear}`);
const seatingPositions = [-0.8, 0, 0.8].map((dx, i) => ({id: `s${i}`, x: 2.75 + dx, y: 4.4, z: 1.2, priority: 'primary'}));
const input = quantity => ({roomDims, screenWidthM, physicsOptions, seatingPositions, quantity,
  rspPosition: {id: 'rsp', __isSyntheticRsp: true, x: 2.75, y: 4.4, z: 1.2}});
const PAIR = ['corners', 'quarter', 'third'];

test('each wall has its own placement for 1, 2 and 4 subwoofers', () => {
  const dims = {...roomDims, screenWidthM};
  const one = names(availableLayouts(dims, 1));
  const two = names(availableLayouts(dims, 2));
  const four = names(availableLayouts(dims, 4));
  for (const p of [...PAIR, 'centre']) assert.ok(one.includes(`front/${p}/null`) && one.includes(`rear/null/${p}`), p);
  for (const p of PAIR) assert.ok(two.includes(`front/${p}/null`) && two.includes(`rear/null/${p}`), p);
  for (const f of [...PAIR, 'centre']) for (const r of [...PAIR, 'centre']) assert.ok(two.includes(`both/${f}/${r}`), `${f}/${r}`);
  for (const f of PAIR) for (const r of PAIR) assert.ok(four.includes(`both/${f}/${r}`), `${f}/${r}`);
  assert.ok(four.every(n => n.startsWith('both/')));
  assert.deepEqual(availableLayouts({...roomDims, heightM: 0.5}, 2), []);
});

test('the other choices are kept only where supported', () => {
  const options = availableLayouts({...roomDims, screenWidthM}, 2);
  assert.deepEqual(nextPick(options, {location: 'front', front: 'third', rear: null}, 'location', 'rear'),
    {location: 'rear', front: null, rear: 'third'});
  assert.deepEqual(nextPick(options, {location: 'both', front: 'quarter', rear: 'third'}, 'rear', 'corners'),
    {location: 'both', front: 'quarter', rear: 'corners'});
});

test('chosen layouts move the sources, carry existing tuning and read seats only', async () => {
  const before = structuredClone(seatingPositions);
  const picks = [[1, {location: 'rear', rear: 'third'}], [2, {location: 'front', front: 'corners'}],
    [2, {location: 'both', front: 'quarter', rear: 'corners'}], [4, {location: 'both', front: 'quarter', rear: 'corners'}]];
  for (const [quantity, selection] of picks) {
    const plan = await preliminaryPlacement({...input(quantity), selection});
    assert.ok(plan && matchesLayout(plan.layout, selection), JSON.stringify(selection));
    assert.equal(plan.sources.length, quantity);
    assert.ok(plan.sources.every(s => Number.isFinite(s.tuning.delayMs)));
  }
  assert.deepEqual(seatingPositions, before);
});

test('selecting the recommended layout ranks to the recommendation', async () => {
  for (const quantity of [1, 2, 4]) {
    const recommended = await preliminaryPlacement(input(quantity));
    if (!recommended.layout.location) continue;
    const chosen = await preliminaryPlacement({...input(quantity), selection: recommended.layout});
    assert.ok(matchesLayout(chosen.layout, recommended.layout));
  }
});