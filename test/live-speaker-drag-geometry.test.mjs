// Live geometric feedback while a loudspeaker is dragged: the seat HUD reads the
// geometric angles (P5, P9, P16) from the temporary drag position, withholds the
// acoustic results that need the full engine, and is never cached.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLiveGeometryMetrics, applyLiveGeometryToSnapshot } from '../src/components/utils/liveSeatGeometry.js';
import { buildSeatHudSnapshot } from '../src/components/utils/buildSeatHudSnapshot.jsx';
import { buildLiveSpeakerPositionMap, applyLiveSpeakerPositions } from '../src/components/room/rv/utils/liveSpeakerPositions.js';

const canon = (role) => String(role || '').toUpperCase();
const noMeta = () => null;

const seat = { id: 'seat-a', x: 2.25, y: 3.0, z: 1.2 };
const spk = (role, x, y, z = 1.2, model = 'evolve-4-2') => ({ id: role, role, model, position: { x, y, z } });

const bed = (slY = 3.0, srY = 3.0) => [
  spk('SL', 0.1, slY), spk('SR', 4.4, srY), spk('SBL', 1.5, 5.9), spk('SBR', 3.0, 5.9),
];
const overheads = (tmlY = 3.0) => [
  spk('TFL', 1.0, 1.2, 2.4), spk('TFR', 3.5, 1.2, 2.4), spk('TML', 1.0, tmlY, 2.4), spk('TMR', 3.5, tmlY, 2.4),
];

const live = (speakers, extra = {}) => ({
  speakers, getCanonicalRole: canon, getSpeakerModelMeta: noMeta, mlp: { x: 2.25, y: 3.0, z: 1.2 }, lcrAimMode: 'flat', roomCenterX: 2.25, ...extra,
});

test('P5 follows the dragged surround and grades the floored value', () => {
  const before = computeLiveGeometryMetrics({ seat, live: live(bed(3.0)) }).p5;
  const after = computeLiveGeometryMetrics({ seat, live: live(bed(1.0)) }).p5;
  assert.ok(Number.isFinite(before.valueDeg) && Number.isFinite(after.valueDeg));
  assert.notEqual(before.valueDeg, after.valueDeg, 'moving SL changes the surround gap');
  assert.equal(after.formatted, `${after.valueDeg}°`);
  assert.equal(after.valueDeg, Math.floor(after.valueDeg));
  const expectedLevel = after.valueDeg <= 50 ? 4 : after.valueDeg <= 60 ? 3 : after.valueDeg <= 80 ? 2 : 1;
  assert.equal(after.level, expectedLevel);
});

test('P9 follows a dragged overhead and keeps the engine grading', () => {
  const near = computeLiveGeometryMetrics({ seat, live: live([...bed(), ...overheads(3.0)]) }).p9;
  const far = computeLiveGeometryMetrics({ seat, live: live([...bed(), ...overheads(4.8)]) }).p9;
  assert.ok(Number.isFinite(near.value) && Number.isFinite(far.value));
  assert.notEqual(near.value, far.value);
  assert.equal(far.formatted, `${far.value.toFixed(1)}°`);
});

test('P9 is not applicable without an overhead layer', () => {
  const p9 = computeLiveGeometryMetrics({ seat, live: live(bed()) }).p9;
  assert.equal(p9.status, 'not_applicable');
});

test('P16 is produced from the live front-loudspeaker geometry', () => {
  const lcr = (flX) => [spk('FL', flX, 0.2), spk('FC', 2.25, 0.2), spk('FR', 3.6, 0.2)];
  const a = computeLiveGeometryMetrics({ seat, live: live(lcr(0.9)) }).p16;
  const b = computeLiveGeometryMetrics({ seat, live: live(lcr(0.1)) }).p16;
  assert.ok(a && b);
});

test('the snapshot shows live angles, withholds engine results and never presents saved geometry as verified', () => {
  const speakers = [...bed(1.0), ...overheads()];
  const staleEngine = {
    perSeatRp22: { 'seat-a': { rp22: {
      5: { valueDeg: 99, level: 1, formatted: '99°' },
      4: { valueDb: 2, level: 4, formatted: '2 dB' },
      6: { valueDb: 1, level: 4, formatted: '1 dB', },
    } } },
  };
  const args = {
    seat, placedSpeakers: speakers, widthM: 4.5, lengthM: 6, heightM: 2.4, screenFrontPlaneM: 0,
    screen: {}, mlp: { x: 2.25, y: 3.0, z: 1.2 }, analysisResult: staleEngine, seatingPositions: [seat],
  };

  // Not dragging: the engine's published values are shown, exactly as before.
  const committed = buildSeatHudSnapshot(args);
  assert.equal(committed.rp22.p5.formatted, '99°');
  assert.equal(committed.rp22.p4.formatted, '2 dB');
  assert.equal(committed.liveGeometryPreview, undefined);

  // Dragging: P5 is read from the live geometry; P4 / P6 wait for the release.
  const dragging = buildSeatHudSnapshot({ ...args, liveGeometry: live(speakers) });
  assert.equal(dragging.liveGeometryPreview, true);
  assert.notEqual(dragging.rp22.p5.formatted, '99°');
  assert.match(dragging.rp22.p5.formatted, /^\d+°$/);
  assert.equal(dragging.rp22.p4.formatted, 'On release');
  assert.equal(dragging.rp22.p6.formatted, 'On release');
  assert.deepEqual(dragging.splAtSeat, { lcr: {}, surrounds: {}, overheads: {} });
  // The seat's own boundary distance does not depend on loudspeakers.
  assert.equal(dragging.rp22.p1.formatted, committed.rp22.p1.formatted);
});

test('the committed snapshot input is not mutated by the preview', () => {
  const data = { rp22: { p1: { formatted: '1.00m' }, p5: { formatted: '99°' } }, splAtSeat: { lcr: { FL: 1 } } };
  const copy = JSON.parse(JSON.stringify(data));
  applyLiveGeometryToSnapshot(structuredClone(data), { seat, live: live(bed()) });
  assert.deepEqual(data, copy);
});

test('live positions overlay only the dragged speaker and leave the committed list alone', () => {
  const committed = bed();
  const draft = committed.map((s) => (s.id === 'SL' ? { ...s, position: { ...s.position, y: 1.5 } } : s));
  const map = buildLiveSpeakerPositionMap(draft, true);
  const effective = applyLiveSpeakerPositions(committed, map);
  assert.equal(effective.find((s) => s.id === 'SL').position.y, 1.5);
  assert.equal(committed.find((s) => s.id === 'SL').position.y, 3.0);
  assert.equal(buildLiveSpeakerPositionMap(draft, false), null);
});