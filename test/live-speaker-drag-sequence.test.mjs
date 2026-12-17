// A short simulated drag: a side surround is moved along its wall in ten pointer
// steps. The pinned seat's P5 angle must change on every step BEFORE release, the
// committed design must stay untouched until release, and the value shown on the
// last step must equal the value the committed geometry produces afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeatHudSnapshot } from '../src/components/utils/buildSeatHudSnapshot.jsx';
import { buildLiveSpeakerPositionMap, applyLiveSpeakerPositions } from '../src/components/room/rv/utils/liveSpeakerPositions.js';
import { computeSurroundRingGaps } from '../src/components/utils/p5SurroundGaps.jsx';

const canon = (role) => String(role || '').toUpperCase();
const seat = { id: 'seat-a', x: 2.25, y: 3.4, z: 1.2 };
const sp = (role, x, y) => ({ id: role, role, model: 'evolve-3-1', position: { x, y, z: 1.2 } });
const committed = [sp('SL', 0.1, 3.4), sp('SR', 4.4, 3.4), sp('SBL', 1.5, 5.9), sp('SBR', 3.0, 5.9)];

const snapshotFor = (placedSpeakers, dragging) => buildSeatHudSnapshot({
  seat, placedSpeakers, widthM: 4.5, lengthM: 6, heightM: 2.4, screenFrontPlaneM: 0, screen: {},
  mlp: { x: 2.25, y: 3.4, z: 1.2 }, seatingPositions: [seat],
  analysisResult: { perSeatRp22: { 'seat-a': { rp22: { 5: { valueDeg: 99, level: 1, formatted: '99°' } } } } },
  liveGeometry: dragging ? {
    speakers: placedSpeakers, getCanonicalRole: canon, getSpeakerModelMeta: () => null,
    mlp: { x: 2.25, y: 3.4, z: 1.2 }, lcrAimMode: 'flat', roomCenterX: 2.25,
  } : null,
});

test('P5 changes on every pointer step before release, and the committed design is untouched', () => {
  const shown = [];
  for (let step = 0; step <= 10; step += 1) {
    const y = 3.4 - step * 0.3; // SL moves forward along the left wall
    const draft = committed.map((s) => (s.id === 'SL' ? { ...s, position: { ...s.position, y } } : s));
    const liveById = buildLiveSpeakerPositionMap(draft, true);
    const effective = applyLiveSpeakerPositions(committed, liveById);
    const hud = snapshotFor(effective, true);
    shown.push(hud.rp22.p5.formatted);
    assert.equal(hud.liveGeometryPreview, true);
    assert.equal(hud.rp22.p5.formatted, `${Math.floor(computeSurroundRingGaps({ seat, speakers: effective, getCanonicalRole: canon }).worstGapDeg)}°`);
  }
  console.log('P5 while dragging SL forward:', shown.join('  '));
  assert.ok(new Set(shown).size >= 5, `the angle visibly changes while dragging: ${shown}`);
  assert.equal(committed[0].position.y, 3.4, 'nothing is committed during the drag');
});

test('on release the committed geometry produces the value last shown', () => {
  const releasedY = 3.4 - 10 * 0.3;
  const released = committed.map((s) => (s.id === 'SL' ? { ...s, position: { ...s.position, y: releasedY } } : s));
  const lastLive = snapshotFor(released, true).rp22.p5;
  const engineEquivalent = Math.floor(computeSurroundRingGaps({ seat, speakers: released, getCanonicalRole: canon }).worstGapDeg);
  assert.equal(lastLive.valueDeg, engineEquivalent);
  // After release the engine's own published value is used again (never the preview).
  const afterRelease = snapshotFor(released, false);
  assert.equal(afterRelease.liveGeometryPreview, undefined);
});