// SEAT-10N: whole-row seat moves. SEAT-10K: independent subwoofer heights.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { useSeatGesture } from '@/components/room/rv/hooks/useSeatGesture';
import { useMouseDownHandler } from '@/components/room/rv/hooks/useMouseDownHandler';
import { useSeatDragHandler } from '@/components/room/rv/hooks/useSeatDragHandler';
import { useSeatingRebuild } from '@/components/hooks/useSeatingRebuild';
import { useElevationDragHandlers } from '@/components/roomdesigner/hooks/useElevationDragHandlers';

const read = path => fs.readFileSync(path, 'utf8');
const row = (n, y) => [1, 2, 3, 4].map(i => ({ id: `seat-r${n}-c${i}`, x: i * 0.6, y, z: 1.2, rowNumber: n, positionSource: 'auto' }));
const two = () => [...row(1, 3), ...row(2, 4.8)];
const mount = hook => {
  function Harness() { hook(); return null; }
  let renderer;
  act(() => { renderer = TestRenderer.create(React.createElement(Harness)); });
  return () => act(() => renderer.update(React.createElement(Harness)));
};

function drag({ selectFirst }) {
  const listeners = {};
  globalThis.window = {
    addEventListener: (t, f) => (listeners[t] ||= []).push(f),
    removeEventListener: (t, f) => { listeners[t] = (listeners[t] || []).filter(x => x !== f); },
  };
  const fire = (t, e) => (listeners[t] || []).slice().forEach(f => f(e));
  const seats = two();
  const start = { current: null }, draft = { current: null };
  const svg = {
    createSVGPoint: () => { const p = { x: 0, y: 0, matrixTransform: () => ({ x: p.x, y: p.y }) }; return p; },
    getScreenCTM: () => ({ inverse: () => ({}) }),
  };
  let gesture;
  mount(() => {
    const { handleSeatDrag } = useSeatDragHandler({ lengthM: 6, seatDragStartRef: start, draftSeatsRef: draft, setSeatDragTick() {} });
    const { handleMouseDown } = useMouseDownHandler({
      byId: new Map(seats.map(s => [s.id, s])), setDragState() {}, setDragWarning() {}, setTooltip() {},
      rsDragLockRef: {}, getCanonicalRole: role => role, widthM: 4.5, lengthM: 6, svgRef: { current: svg }, roomRect: { x: 0, y: 0 }, scale: 100,
      viewOffsetPx: { x: 0, y: 0 }, isAnyDraggingRef: {}, activeDragRef: { current: null }, dragOffsetRoomRef: {},
      seatDragStartRef: start, seatingPositions: seats, draftSeatsRef: draft, isDraggingSeatRef: {},
    });
    gesture = useSeatGesture({ handleMouseDown, handleSeatClick() {}, handleMouseUp() {},
      handleMouseMove: e => handleSeatDrag(seats[1].id, { y: e.clientY / 100 }) });
  });
  const event = { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: 120, clientY: 300,
    preventDefault() {}, stopPropagation() {}, currentTarget: {}, target: {} };
  const press = () => act(() => gesture.seatGesture.onSeatPointerDown(event, seats[1]));
  if (selectFirst) { press(); act(() => fire('pointerup', event)); }
  press();
  act(() => fire('pointermove', { ...event, clientY: 340 }));
  delete globalThis.window;
  return draft.current.map(s => Number(s.y.toFixed(3)));
}

test('selected and unselected seats both move the whole row, never another row', () => {
  for (const selectFirst of [true, false]) assert.deepEqual(drag({ selectFirst }), [3.4, 3.4, 3.4, 3.4, 4.8, 4.8, 4.8, 4.8]);
  assert.doesNotMatch(read('src/components/room/rv/hooks/useSeatGesture.jsx'), /guideActive|'single'/);
});

// After Reset Room, a change to the stored row position rebuilds the layout.
test('a released row holds every row in place through a rebuild', () => {
  for (const movedRow of [1, 2]) {
    const appState = {
      isHydrated: true, isProjectHydrationReady: true, activeVersionId: 'v', seatingPositions: two(),
      seatingBlockOffset: 3, rowCentersM: [3, 4.8], mlpY_m: 3, roomResetEpoch: 1, rspMode: 'auto_from_screen',
      screen: { visibleWidthInches: 100 }, screenFrontPlaneM: 0.1,
      setSeatingPositions: next => { appState.seatingPositions = typeof next === 'function' ? next(appState.seatingPositions) : next; },
      setRowCentersM: next => { appState.rowCentersM = next; },
    };
    globalThis.window = { location: { pathname: '/', search: '' }, addEventListener() {}, removeEventListener() {} };
    const update = mount(() => useSeatingRebuild({
      appState, resolvedProjectId: 'p', loadState: { phase: 'loaded' }, seatingConfigEpoch: 0,
      seatingLoadedEpochRef: { current: 0 }, didUserRequestResetRef: { current: false },
      _seatsPerRowByRow: [4, 4], _seatSpacing: 0.6, _rowSpacingM: 1.8, seatingArrangementBasis: 'front',
      stableDimensions: { width: 4.5, length: 6 },
    }));
    const moved = two().map(s => ({ ...s, y: s.rowNumber === movedRow ? s.y + 0.4 : s.y, positionSource: 'user' }));
    const expected = moved.map(s => Number(s.y.toFixed(3)));
    appState.setSeatingPositions(moved);
    appState.seatingBlockOffset = moved[0].y;
    appState.rowCentersM = [moved[0].y, moved[4].y];
    update();
    assert.deepEqual(appState.seatingPositions.map(s => Number(s.y.toFixed(3))), expected);
  }
});

test('a front height drag stores only the held subwoofer; horizontal pairing remains', () => {
  let instances = ['a', 'b'].map((id, i) => ({ id, model: 'sub3-12', enabled: true, legacyGroup: 'front',
    position: { x: 1 + i * 2.5, y: 0.2 }, bottomHeightM: 0.8 }));
  let handlers;
  mount(() => {
    handlers = useElevationDragHandlers({ stableDimensions: { widthM: 4.5 }, placedSpeakers: [],
      appState: { subwooferInstances: instances },
      compat: { hasCanonicalInstances: true, commitInstances: next => { instances = next; } } });
  });
  act(() => handlers.handleFrontSubMoved({ movedBySubId: { a: { x: 1, z: 1.5 } }, axis: 'z' }));
  assert.ok(instances[0].bottomHeightM > 0.8);
  assert.equal(instances[1].bottomHeightM, 0.8);
  const elevation = read('src/components/room/FrontElevation.jsx');
  assert.match(elevation, /totalFrontSubs === 2 && drag\.axisLocked === 'x'/);
  assert.doesNotMatch(elevation, /totalFrontSubs === 2 && drag\.axisLocked === 'z'/);
});