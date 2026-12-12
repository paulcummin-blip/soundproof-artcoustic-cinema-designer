import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildRoomResponseDisplay, computeNominalOffsetDb, resolveRoomResponseYDomain } from "../src/components/room/bass/roomResponseDisplay.js";
import { resolveOptimisationTransitionHz } from "../src/components/room/bass/optimisationTransitionAuthority.js";
import { DEFAULT_ROOM_PREVIEW_SELECTION } from "../src/components/room/bass/roomPreviewEligibility.js";

const curve = (fn) => Array.from({ length: 320 }, (_, i) => {
  const frequency = 20 * Math.pow(2, (i / 96));
  return { frequency, spl: fn(frequency) };
}).filter((p) => p.frequency <= 200);
const preview = (data, label = "Room Response Preview") => ({ id: "placement-preview", color: "#16A34A", kind: "room-response-preview", label, data });

test("offset places the average at ~95 dB and preserves the exact shape", () => {
  const data = curve((f) => 70 + 12 * Math.sin(f / 9) - (Math.abs(f - 63) < 1 ? 30 : 0));
  const out = buildRoomResponseDisplay([preview(data)]);
  const mean = out.series[0].data.filter((p) => p.frequency >= 20 && p.frequency <= 200).reduce((s, p, _, a) => s + p.spl / a.length, 0);
  assert.ok(Math.abs(mean - 95) < 1e-9);
  const delta = out.series[0].data.map((p, i) => p.spl - data[i].spl);
  assert.ok(delta.every((d) => Math.abs(d - out.offsetDb) < 1e-9), "one constant offset");
  assert.deepEqual(out.series[0].data.map((p) => p.frequency), data.map((p) => p.frequency));
});

test("single curve is black and named Room Response", () => {
  const out = buildRoomResponseDisplay([preview(curve(() => 80))]);
  assert.equal(out.series[0].color, "#1B1A1A");
  assert.equal(out.series[0].label, "Room Response");
});

test("y range is whole 10 dB steps, holds every point with padding and spans at least 40 dB", () => {
  const out = buildRoomResponseDisplay([preview(curve((f) => (f > 100 ? 120 : 40)))]);
  const [lo, hi] = out.yDomain;
  assert.equal(lo % 10, 0); assert.equal(hi % 10, 0);
  const values = out.series[0].data.map((p) => p.spl);
  assert.ok(lo < Math.min(...values) && hi > Math.max(...values));
  assert.ok(hi - lo >= 40);
  const [a, b] = resolveRoomResponseYDomain([{ data: [{ frequency: 50, spl: 94 }, { frequency: 60, spl: 96 }] }]);
  assert.equal(b - a, 40);
});

test("all-seats share one offset and keep their own colours; non-preview series untouched", () => {
  const a = preview(curve(() => 70), "S1"); const b = preview(curve(() => 80), "S2"); a.color = "#111"; b.color = "#222";
  const out = buildRoomResponseDisplay([a, b]);
  assert.equal(out.series[0].color, "#111");
  assert.ok(Math.abs((out.series[1].data[0].spl - out.series[0].data[0].spl) - 10) < 1e-9);
  const raw = [{ id: "raw", kind: "raw", data: curve(() => 90) }];
  assert.equal(buildRoomResponseDisplay(raw).series, raw);
  assert.equal(computeNominalOffsetDb([]), 0);
});

test("Schroeder frequency follows room volume", () => {
  const small = resolveOptimisationTransitionHz({ widthM: 4, lengthM: 5, heightM: 2.4 });
  const large = resolveOptimisationTransitionHz({ widthM: 6, lengthM: 9, heightM: 3 });
  assert.ok(Math.abs(small - 2000 * Math.sqrt(0.4 / 48)) < 1e-9);
  assert.ok(large < small);
});

test("RSP room response is prepared by default; graph defaults to Room Response with Graph Options", () => {
  assert.deepEqual(DEFAULT_ROOM_PREVIEW_SELECTION, { mode: "rsp" });
  const src = fs.readFileSync("src/components/room/BassResponse.jsx", "utf8");
  assert.match(src, /useState\("room"\)/);
  assert.match(src, /<GraphOptionsPanel>/);
  const graph = fs.readFileSync("src/components/room/bass/BassGraph.jsx", "utf8");
  assert.match(graph, /Schroeder \$\{schroederFrequency\.toFixed\(0\)\} Hz/);
});