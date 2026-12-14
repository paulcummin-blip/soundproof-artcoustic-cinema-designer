import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareStage1Context, computeStage1SourceTransfer } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
test('coincident RSP and listener reuse only the exact same complex transfer within a single source', () => {
  const rspPosition = {x: 2, y: 3, z: 1.2};
  const ctx = prepareStage1Context({
    roomDims: {widthM: 4, lengthM: 5, heightM: 2.4}, rspPosition,
    seatingPositions: [{...rspPosition, id:'centre'}, {...rspPosition, id:'other', y:3.000001}, {...rspPosition, id:'raised', z:1.6}],
    physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
  });
  const src = {xNorm:0.25,yNorm:0};
  const a = computeStage1SourceTransfer(src,ctx,8);
  const b = computeStage1SourceTransfer(src,ctx,32);
  assert.equal(Object.keys(a).length,4);
  assert.ok(a.__rsp__ === a.__seat_0__);
  assert.ok(a.__rsp__ !== a.__seat_1__ && a.__rsp__ !== a.__seat_2__);
  assert.notDeepEqual(a.__seat_0__,a.__seat_1__);
  assert.ok(b.__rsp__ === b.__seat_0__ && b.__rsp__ !== a.__rsp__);
  assert.ok(b.__rsp__.freqsHz.length > a.__rsp__.freqsHz.length);
});
