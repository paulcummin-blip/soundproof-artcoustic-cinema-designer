import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("./_alias-loader.mjs", import.meta.url);

const { recentreSeatingRows, seatingCentreX } = await import("../src/components/room/seatingCentreline.js");

const rowOf = (rowNumber, count, startX, y, z, extra = {}) =>
  Array.from({ length: count }, (_, i) => ({
    id: `seat-r${rowNumber}-c${i + 1}`, x: startX + i * 0.6, y, z, rowNumber,
    positionSource: "auto", platformHeightM: rowNumber === 1 ? 0 : 0.3 * (rowNumber - 1),
    priority: i === 0 ? "primary" : "secondary", isPrimary: i === 0, ...extra,
  }));
const centreOf = (seats, row) => {
  const xs = seats.filter((s) => s.rowNumber === row).map((s) => s.x);
  return (Math.min(...xs) + Math.max(...xs)) / 2;
};
// Three rows with different seat counts, all stale at X = 2.00 (room was 4.0 m wide).
const stale = () => [
  ...rowOf(1, 4, 2.0 - 0.9, 1.4, 1.2),
  ...rowOf(2, 3, 2.0 - 0.6, 3.2, 1.5),
  ...rowOf(3, 2, 2.0 - 0.3, 5.0, 1.8),
];
const strip = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");

test("reopening a design with stale coordinates recentres every row on W/2", () => {
  const out = recentreSeatingRows(stale(), 4.26);
  [1, 2, 3].forEach((r) => assert.ok(Math.abs(centreOf(out, r) - 2.13) < 1e-9, `row ${r}`));
});

test("increasing and decreasing room width recentres every row", () => {
  let seats = recentreSeatingRows(stale(), 4.26);
  for (const w of [5.4, 3.8, 6.0, 3.0, 4.26]) {
    seats = recentreSeatingRows(seats, w);
    [1, 2, 3].forEach((r) => assert.ok(Math.abs(centreOf(seats, r) - w / 2) < 1e-9, `W=${w} row ${r}`));
  }
});

test("only X changes: spacing, Y, ear height, platform height, priority and ids are preserved", () => {
  const before = stale();
  const after = recentreSeatingRows(before, 4.26);
  assert.equal(after.length, before.length);
  after.forEach((s, i) => {
    const b = before[i];
    ["id", "y", "z", "rowNumber", "platformHeightM", "priority", "isPrimary", "positionSource"].forEach((k) =>
      assert.equal(s[k], b[k], `${k} of ${b.id}`));
  });
  [1, 2, 3].forEach((r) => {
    const a = after.filter((s) => s.rowNumber === r), b = before.filter((s) => s.rowNumber === r);
    a.forEach((s, i) => i && assert.ok(Math.abs((s.x - a[i - 1].x) - (b[i].x - b[i - 1].x)) < 1e-9));
  });
});

test("already-centred seating is returned unchanged (same reference, no write, no invalidation)", () => {
  const centred = recentreSeatingRows(stale(), 4.26);
  assert.equal(recentreSeatingRows(centred, 4.26), centred);
});

test("manually repositioned (user-placed) seats get no exception: every row is centred", () => {
  const seats = [...rowOf(1, 3, 0.5, 1.4, 1.2), ...rowOf(2, 3, 0.5, 3.2, 1.5)]
    .map((s) => ({ ...s, positionSource: "user" }));
  seats[1] = { ...seats[1], x: seats[1].x + 0.2 }; // a stray lateral offset on one seat
  const out = recentreSeatingRows(seats, 4.26);
  [1, 2].forEach((r) => assert.ok(Math.abs(centreOf(out, r) - 2.13) < 1e-9, `row ${r}`));
  out.forEach((s, i) => {
    ["y", "z", "priority", "platformHeightM", "positionSource"].forEach((k) => assert.equal(s[k], seats[i][k], k));
  });
});

test("seat dragging is longitudinal only: the drag handler never writes seat X", () => {
  const src = fs.readFileSync(new URL("../src/components/room/rv/hooks/useSeatDragHandler.jsx", import.meta.url), "utf8");
  const code = strip(src);
  assert.doesNotMatch(code, /\bx:\s|\.x\s*=/);
  assert.match(code, /y: baseY \+ clampedDelta/);
});

test("the centreline rule has no user-placed exception", () => {
  const src = fs.readFileSync(new URL("../src/components/room/seatingCentreline.js", import.meta.url), "utf8");
  assert.doesNotMatch(strip(src), /positionSource|userPlaced/);
});

test("invalid width or empty seating is a no-op; independent RSP is not a seat", () => {
  const seats = stale();
  assert.equal(recentreSeatingRows(seats, 0), seats);
  assert.equal(recentreSeatingRows(seats, NaN), seats);
  assert.equal(seatingCentreX(4.26), 2.13);
  const empty = [];
  assert.equal(recentreSeatingRows(empty, 4.26), empty);
  const src = fs.readFileSync(new URL("../src/components/room/seatingCentreline.js", import.meta.url), "utf8");
  assert.doesNotMatch(strip(src), /manual_rsp|manualRsp|rspMode|mlpX/);
});

test("engineering fingerprints include seat X, so moved seats invalidate prior results", () => {
  const src = fs.readFileSync(new URL("../src/components/room/bass/stage1/stage1Fingerprint.js", import.meta.url), "utf8");
  assert.match(src, /x: Math\.round\(seat\.x \* 1000\) \/ 1000/);
  const bass = fs.readFileSync(new URL("../src/components/room/bass/bassAnalysisFingerprints.js", import.meta.url), "utf8");
  assert.match(bass, /normalizeSeat/);
});

test("the System Designer mounts the centreline hook with the loaded room width", () => {
  const page = fs.readFileSync(new URL("../src/pages/RoomDesigner.jsx", import.meta.url), "utf8");
  assert.match(page, /useSeatingCentreline\(\{ appState,/);
  const hook = fs.readFileSync(new URL("../src/components/hooks/useSeatingCentreline.js", import.meta.url), "utf8");
  assert.match(hook, /isProjectHydrationReady/);
  assert.match(hook, /isSharedReadOnly/);
});