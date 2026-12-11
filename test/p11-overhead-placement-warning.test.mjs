import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("./_alias-loader.mjs", import.meta.url);

const { computeP11Compliance } = await import("../src/components/utils/rp22/computeP11Compliance.js");
const { evaluateAndRecordAll } = await import("../src/components/room/placementZone/evaluateAndRecordAll.js");
const { getWarnedSpeakerIds, clearAllPlacementWarnings } = await import("../src/components/room/placementZone/placementWarningStore.js");

// Room 6.0 x 7.0, FL/FR at x=1.0/5.0, one row of seats at x=2.5 and 3.5 (y=3.5).
// Upper-front lateral corridors: x 1.0–2.5 (left) and 3.5–5.0 (right), y 0.05–3.5.
const dims = { widthM: 6, lengthM: 7, heightM: 2.6 };
const mlp = { x: 3, y: 3.5, z: 1.2 };
const seats = [
  { id: "s1", x: 2.5, y: 3.5, earHeightM: 1.2 },
  { id: "s2", x: 3.5, y: 3.5, earHeightM: 1.2 },
];
const spk = (id, role, x, y) => ({ id, role, model: "T1", position: { x, y, z: 2.4 } });
const fixed = [spk("fl", "FL", 1.0, 0.1), spk("fr", "FR", 5.0, 0.1)];

function run(tfl, tfr) {
  const speakers = [...fixed, spk("tfl", "TFL", tfl[0], tfl[1]), spk("tfr", "TFR", tfr[0], tfr[1])];
  const ctx = { placedSpeakers: speakers, seatingPositions: seats, dimensions: dims, mlpPoint: mlp, getSpeakerModelMeta: () => null };
  const p11 = computeP11Compliance({ speakers, ...ctx });
  clearAllPlacementWarnings();
  evaluateAndRecordAll(speakers, ctx);
  const warned = new Set(getWarnedSpeakerIds());
  clearAllPlacementWarnings();
  return { p11, warned, formalOutside: new Set(p11.outsideSpeakers.map((s) => s.id)) };
}

function assertSame({ p11, warned, formalOutside }) {
  assert.deepEqual([...warned].sort(), [...formalOutside].sort());
  assert.equal(p11.level, formalOutside.size === 0 ? "L4" : "L1");
}

test("symmetric layout inside the corridors: nothing flagged", () => {
  const r = run([1.8, 1.5], [4.2, 1.5]);
  assert.equal(r.warned.size, 0);
  assertSame(r);
});

test("symmetric layout outside the corridors: both overheads flagged, matching P11", () => {
  const r = run([3.0 - 0.2, 1.5], [3.0 + 0.2, 1.5]);
  assert.deepEqual([...r.warned].sort(), ["tfl", "tfr"]);
  assertSame(r);
});

test("asymmetric layout: only the outside overhead is flagged, matching P11", () => {
  const a = run([1.8, 1.5], [3.0, 1.5]);
  assert.deepEqual([...a.warned], ["tfr"]);
  assertSame(a);
  const b = run([3.0, 1.5], [4.2, 1.5]);
  assert.deepEqual([...b.warned], ["tfl"]);
  assertSame(b);
});

test("zone boundaries are inclusive and identical in both results", () => {
  // x on corridor edges and y on the front-zone edge (3.5) are inside.
  const onEdge = run([2.5, 3.5], [3.5, 3.5]);
  assert.equal(onEdge.warned.size, 0);
  assertSame(onEdge);
  const justOut = run([2.5001, 1.5], [3.4999, 1.5]);
  assert.deepEqual([...justOut.warned].sort(), ["tfl", "tfr"]);
  assertSame(justOut);
  const yOut = run([1.8, 3.5001], [4.2, 3.5001]);
  assertSame(yOut);
});

test("plan-view overhead icons read the same placement-warning store as bed speakers", () => {
  const src = fs.readFileSync(new URL("../src/components/room/rv/hooks/useOverheadIconElements.jsx", import.meta.url), "utf8");
  assert.match(src, /usePlacementWarnings\(\)/);
  assert.match(src, /placementWarning=\{warnedSpeakerIds\.has\(spk\.id \|\| getCanonicalRole\(spk\.role\)\)\}/);
});