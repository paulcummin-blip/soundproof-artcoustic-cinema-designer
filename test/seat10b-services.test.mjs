// SEAT-10B: the pooled field equals the single-worker field, and the selected
// quantity is searched first. Browser workers are stood in for in-process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { guideGrid, prepareGuide } from '@/components/room/bass/seatingGuide/guideField';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const posts = [];
globalThis.self = {postMessage: message => posts.push(message)};
const until = async done => { while (!done()) await new Promise(resolve => setTimeout(resolve, 5)); };

test('the selected quantity is searched before the background quantities', async () => {
  await import('@/components/room/bass/seatingGuide/preliminary.worker');
  const input = {roomDims: {widthM: 5, lengthM: 6, heightM: 2.4}, screenWidthM: 2.54, physicsOptions,
    seatingPositions: [{id: 's', x: 2.5, y: 3.5, z: 1.2, priority: 'primary'}],
    rspPosition: {id: 'rsp', __isSyntheticRsp: true, x: 2.5, y: 3.5, z: 1.2}};
  self.onmessage({data: {input, priority: 4, quantities: [2, 4, 1]}});
  await until(() => posts.length === 3);
  assert.equal(posts[0].quantity, 4);
  assert.ok(posts.every(p => p.plan.sources.length === p.quantity));
});

test('pooled field matches the single-worker field exactly; seats are exact', async () => {
  class FakeWorker {
    postMessage({id, setupKey, points, includeFocusSamples}) {
      setTimeout(() => this.onmessage({data: {id, values: prepareGuide(JSON.parse(setupKey))(points, includeFocusSamples)}}), 0);
    }
    terminate() {}
  }
  globalThis.Worker = FakeWorker;
  Object.defineProperty(globalThis, 'navigator', {value: {hardwareConcurrency: 6}, configurable: true});
  const service = await import('@/components/room/bass/seatingGuide/fieldService');
  const setup = {roomDims: {widthM: 3.2, lengthM: 4, heightM: 2.4}, z: 1.2, physicsOptions,
    subsForSimulation: [{id: 'a', x: 0.8, y: 0.14, z: 1.1, tuning: {gainDb: 0, delayMs: 0, polarity: 1}},
      {id: 'b', x: 2.1, y: 3.86, z: 0.4, tuning: {gainDb: -2, delayMs: 3, polarity: 1}}]};
  const key = JSON.stringify(setup);
  const seat = {x: 1.6, y: 2.5, z: 1.2};
  service.wantFields([key]);
  service.checkSeats(key, [seat]);
  await until(() => service.getField(key)?.complete && service.getSeatDepth(key, seat));
  let expected;
  for (const field of guideGrid(setup, prepareGuide(setup))) if (field) expected = field;
  assert.deepEqual(service.getField(key), expected);
  assert.deepEqual(service.getSeatDepth(key, seat), prepareGuide(setup)([seat])[0]);
});
