// SCREEN-01A: a screen-width change returns the RSP to 57.5° and moves seating with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { useScreenSizeReposition } from '@/components/hooks/useScreenSizeReposition';
import { useSeatingRebuild } from '@/components/hooks/useSeatingRebuild';
import { resolveDefaultRsp } from '@/components/room/seating/defaultSeatingAuthority';
import { resolveRspScreenWidthM } from '@/components/room/rsp/screenGeometryResolver';

globalThis.window = { location: { pathname: '/', search: '' }, addEventListener() {}, removeEventListener() {} };

const PLANE = 0.2;
const seatsAt = rows => rows.flatMap((y, r) => [-0.3, 0.3].map((dx, c) => ({
  id: `seat-r${r + 1}-c${c + 1}`, x: 2.5 + dx, y, z: 1.2 + r * 0.3, rowNumber: r + 1, positionSource: 'auto' })));
const round = v => Math.round(v * 1000) / 1000;
const autoY = screen => resolveDefaultRsp({ screen, screenFrontPlaneM: PLANE, roomWidthM: 5 }).y;
const angle = (screen, y) => 2 * Math.atan(resolveRspScreenWidthM(screen) / 2 / (y - PLANE)) * 180 / Math.PI;

/** A loaded project with the real screen setter and seating rebuild. */
function open(saved, { length = 6 } = {}) {
  const state = {
    isHydrated: true, isProjectHydrationReady: true, activeVersionId: 'v', screenFrontPlaneM: PLANE,
    roomElements: [], ...structuredClone(saved),
  };
  const set = key => next => { state[key] = typeof next === 'function' ? next(state[key]) : next; };
  for (const key of ['screen', 'seatingPositions', 'rowCentersM', 'mlpY_m', 'rspMode', 'manualRspX_m', 'manualRspY_m', 'designatedRspSeatId', 'seatingBlockOffset']) {
    state[`set${key[0].toUpperCase()}${key.slice(1)}`] = set(key);
  }
  const loaded = { current: 0 }, reset = { current: false };
  let api;
  function Harness() {
    api = useScreenSizeReposition({ appState: state, roomLengthM: length, roomWidthM: 5, reference: 'front' });
    useSeatingRebuild({
      appState: state, resolvedProjectId: 'p', loadState: { phase: 'loaded' }, seatingConfigEpoch: 0,
      seatingLoadedEpochRef: loaded, didUserRequestResetRef: reset, screenRepositionRef: api.screenRepositionRef,
      seatingArrangementBasis: 'front', _seatsPerRowByRow: state.rows, _seatSpacing: 0.6, _rowSpacingM: 1.8,
      stableDimensions: { width: 5, length },
    });
    return null;
  }
  let renderer;
  act(() => { renderer = TestRenderer.create(React.createElement(Harness)); });
  const render = () => act(() => renderer.update(React.createElement(Harness)));
  const ys = () => [...new Set(state.seatingPositions.map(s => round(s.y)))];
  const resize = inches => {
    const before = ys();
    act(() => api.setScreenGuarded({ ...state.screen, visibleWidthInches: inches }));
    render(); render();
    return { before, after: ys() };
  };
  return { state, render, resize, ys };
}

function saved(inches, rows, extra = {}) {
  const screen = { visibleWidthInches: inches, aspectRatio: '16:9' };
  return { screen, seatingPositions: seatsAt(rows), rowCentersM: rows, rows: rows.map(() => 2),
    mlpY_m: autoY(screen), rspMode: 'auto_from_screen', seatingBlockOffset: 0, ...extra };
}

function report(label, design, move) {
  const y = design.state.mlpY_m;
  console.log(`${label}: RSP expected ${autoY(design.state.screen).toFixed(3)} actual ${y.toFixed(3)} m; `
    + `angle ${angle(design.state.screen, y).toFixed(2)}°; rows ${move.before} -> ${move.after}`);
}

function assertAt575(design) {
  assert.ok(Math.abs(design.state.mlpY_m - autoY(design.state.screen)) < 0.001);
  assert.ok(Math.abs(angle(design.state.screen, design.state.mlpY_m) - 57.5) < 0.05);
}

test('100 to 160 to 100, manual moves, then another change', () => {
  const design = open(saved(100, [3.31]));
  for (const [label, inches] of [['100->160', 160], ['160->100', 100]]) {
    const move = design.resize(inches);
    report(label, design, move);
    assertAt575(design);
    assert.equal(move.after[0], round(autoY(design.state.screen)));
  }
  Object.assign(design.state, { rspMode: 'manual_position', manualRspY_m: 4.4, mlpY_m: 4.4,
    seatingPositions: seatsAt([4.9]).map(s => ({ ...s, positionSource: 'user' })), seatingBlockOffset: 4.9 });
  design.render();
  assert.deepEqual(design.ys(), [4.9], 'manual positions stay');
  const move = design.resize(160);
  report('manual then 100->160', design, move);
  assertAt575(design);
  assert.equal(design.state.rspMode, 'auto_from_screen');
  assert.equal(design.state.manualRspY_m, null);
  assert.equal(move.after[0], round(autoY(design.state.screen)));
  assert.equal(design.state.seatingBlockOffset, design.state.rowCentersM[0]);
});

test('reopening keeps saved seats; unrelated changes move nothing', () => {
  const design = open(saved(160, [4.5], { mlpY_m: 4, rspMode: 'manual_position', manualRspY_m: 4 }));
  design.render();
  design.state.roomElements = [{ type: 'door', wall: 'left', pos_m: 1 }];
  design.render();
  act(() => {});
  assert.deepEqual(design.ys(), [4.5]);
  assert.equal(design.state.rspMode, 'manual_position');
  console.log('reopen + unrelated element: rows 4.5 -> 4.5, RSP 4 -> 4');
});

test('multiple rows keep their spacing and seat positions across the width', () => {
  const design = open(saved(100, [2.6, 4.2]));
  const x = design.state.seatingPositions.map(s => s.x);
  const move = design.resize(160);
  report('two rows 100->160', design, move);
  assertAt575(design);
  assert.equal(round(move.after[1] - move.after[0]), 1.6);
  assert.deepEqual(design.state.seatingPositions.map(s => s.x), x);
});

test('a short room limits the move as one block', () => {
  const design = open(saved(100, [2.6, 4.2]), { length: 4.8 });
  const move = design.resize(160);
  report('two rows in a 4.8 m room', design, move);
  assert.equal(move.after[1], 4.8);
  assert.equal(round(move.after[1] - move.after[0]), 1.6);
});