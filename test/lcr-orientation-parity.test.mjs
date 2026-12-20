// LCR-ORIENTATION-PARITY — REPORT-07B.3R.3
// ---------------------------------------------------------------------------
// One loudspeaker orientation authority. A front cabinet's plan orientation is
// resolved from the design's own LCR aim, never from a default of "straight".
//
// The defect this protects against: report consumers that were given the
// installed model but no aim context silently drew the front pair square to the
// screen while the authoritative design had it angled. The same cinema was
// drawn angled on P7 and on the room plans and straight on P12, P2 and P5.
//
//   TEST 1  Angled aim → the yaw from the cabinet to the reference seat
//   TEST 2  Flat aim → exactly 0°, so a legitimate zero stays zero
//   TEST 3  Angled aim with no reference seat → 0°, never an invented angle
//   TEST 4  The pair is mirrored: equal and opposite for symmetric cabinets
//   TEST 5  A cabinet at the reference seat resolves to 0°, never NaN
// ---------------------------------------------------------------------------
import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveLcrYawDeg } from '../src/components/utils/speakerAimResolver.jsx';

const RSP = { x: 0, y: 4 };
const FL = { role: 'FL', position: { x: -2, y: 0.3 } };
const FR = { role: 'FR', position: { x: 2, y: 0.3 } };

// The one yaw convention: 0° faces into the room (+Y), clockwise positive.
const yawToRsp = (pos, mlp) => -(Math.atan2(mlp.x - pos.x, mlp.y - pos.y) * 180) / Math.PI;

test('angled LCR aim resolves the yaw from the cabinet to the reference seat', () => {
  const left = resolveLcrYawDeg({ speaker: FL, mlpPos: RSP, lcrAimMode: 'angled' });
  const right = resolveLcrYawDeg({ speaker: FR, mlpPos: RSP, lcrAimMode: 'angled' });

  assert.ok(Math.abs(left - yawToRsp(FL.position, RSP)) < 1e-9, 'the left cabinet yaw is not the authoritative yaw');
  assert.ok(Math.abs(right - yawToRsp(FR.position, RSP)) < 1e-9, 'the right cabinet yaw is not the authoritative yaw');
  assert.ok(Math.abs(left) > 1, 'an angled front cabinet resolved as straight');
  assert.ok(Math.abs(right) > 1, 'an angled front cabinet resolved as straight');
});

test('flat LCR aim is exactly 0°, so a legitimate zero stays zero', () => {
  for (const speaker of [FL, FR]) {
    assert.equal(resolveLcrYawDeg({ speaker, mlpPos: RSP, lcrAimMode: 'flat' }), 0);
    assert.equal(resolveLcrYawDeg({ speaker, mlpPos: RSP, lcrAimMode: null }), 0);
    assert.equal(resolveLcrYawDeg({ speaker, mlpPos: RSP }), 0);
  }
});

test('angled aim with no reference seat never invents an angle', () => {
  for (const mlpPos of [null, undefined, { x: NaN, y: 4 }, {}]) {
    assert.equal(resolveLcrYawDeg({ speaker: FL, mlpPos, lcrAimMode: 'angled' }), 0);
  }
});

test('the front pair is mirrored about the room centreline', () => {
  const left = resolveLcrYawDeg({ speaker: FL, mlpPos: RSP, lcrAimMode: 'angled' });
  const right = resolveLcrYawDeg({ speaker: FR, mlpPos: RSP, lcrAimMode: 'angled' });
  assert.ok(left < 0 && right > 0, 'a symmetric pair must converge on the reference seat');
  assert.ok(Math.abs(left + right) < 1e-9, 'the pair is not equal and opposite');
});

test('a cabinet at the reference seat resolves to 0°, never NaN', () => {
  const yaw = resolveLcrYawDeg({
    speaker: { role: 'FL', position: { x: 0, y: 4 } },
    mlpPos: RSP,
    lcrAimMode: 'angled',
  });
  assert.equal(Number.isFinite(yaw), true);
  assert.equal(yaw, 0);
});