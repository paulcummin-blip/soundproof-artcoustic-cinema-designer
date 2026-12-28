// SEAT-10F: four-sub splits, shared candidates, per-seat ear height and row geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { screenRow, standardArrangements } from '@/components/room/bass/seatingGuide/standardArrangements';
import { stage1Installation } from '@/components/room/bass/stage1/stage1Installation';
import { stage1CandidateFeasibility } from '@/components/room/bass/stage1/stage1PhysicalFeasibility';
import { prepareGuide } from '@/components/room/bass/seatingGuide/guideField';
import { listenerPosition } from '@/components/room/bass/seatingGuide/guideInputs';
import { useSeatDragHandler } from '@/components/room/rv/hooks/useSeatDragHandler';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

test('even a physically buildable single-wall row is not an approved four-sub recommendation', () => {
  const roomDims = {widthM: 5.5, lengthM: 7.2, heightM: 2.7};
  const row = screenRow((2.657 - 0.6) / 2 / 5.5);
  assert.equal(stage1CandidateFeasibility(row, roomDims).feasible, true);
  assert.equal(stage1Installation(roomDims).accept(row), false);
  for (const s of row.sources) assert.ok(Math.abs(s.xNorm * 5.5 - 2.75) + 0.3 <= 2.657 / 2 + 1e-9);
  assert.equal(standardArrangements(4).length, 3);
});

test('each seat is assessed at its own ear height, alone or in a batch', () => {
  const evaluate = prepareGuide({roomDims: {widthM: 5.5, lengthM: 7.2, heightM: 2.7}, physicsOptions,
    subsForSimulation: [{id: 'a', x: 1.8, y: 0.14, z: 1.1, tuning: {gainDb: 0, delayMs: 0, polarity: 1}}]});
  const row = z => [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5].map(y => listenerPosition({x: 2.45, y, z}));
  const seats = [...row(1.2), ...row(1.9)];
  const together = evaluate(seats);
  assert.deepEqual(together, seats.map(seat => evaluate([seat])[0]));
  assert.notDeepEqual(together.slice(0, 8), together.slice(8));
});

test('a row drag keeps its geometry; a selected seat moves alone', () => {
  const seats = [1.85, 2.45, 3.05].flatMap((x, i) => [
    {id: `a${i}`, x, y: 3, z: 1.2, rowNumber: 1}, {id: `b${i}`, x, y: 4, z: 1.6, rowNumber: 2}]);
  const drag = ids => {
    const draftSeatsRef = {current: seats.map(s => ({...s}))};
    const seatDragStartRef = {current: {startCursorY: 4, scope: ids.length > 1 ? 'row' : 'single',
      baselineYById: Object.fromEntries(seats.filter(s => ids.includes(s.id)).map(s => [s.id, s.y]))}};
    let handler;
    renderToString(React.createElement(() => {
      handler = useSeatDragHandler({lengthM: 7.2, draftSeatsRef, seatDragStartRef, setSeatDragTick() {}});
      return null;
    }));
    handler.handleSeatDrag(ids[0], {y: 4.5});
    return draftSeatsRef.current;
  };
  for (const ids of [['b0', 'b1', 'b2'], ['b1']]) {
    assert.deepEqual(drag(ids), seats.map(s => ids.includes(s.id) ? {...s, y: 4.5} : s));
  }
});