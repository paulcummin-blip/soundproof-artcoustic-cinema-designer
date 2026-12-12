import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {
  resolveDefaultRsp, isGeneratedLayout, alignGeneratedSeats,
} from "../src/components/room/seating/defaultSeatingAuthority.js";
import { computeEffectiveRsp } from "../src/components/room/rsp/computeEffectiveRsp.js";

const IN = 0.0254;
const dist57 = (widthM) => widthM / (2 * Math.tan((57.5 / 2) * Math.PI / 180));
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

// Default project room: 4.5 x 6.0 x 2.4 m, default 120" screen, 0.6 m seat spacing.
const ROOM_W = 4.5, SPACING = 0.6;
const defaultSeats = (y) => [1, 2, 3].map((c) => ({
  id: `seat-r1-c${c}`, x: ROOM_W / 2 + (c - 2) * SPACING, y, z: 1.2, rowNumber: 1,
  positionSource: "auto", priority: "secondary",
}));

test("default RSP uses the 57.5° distance from the actual viewable width and the screen plane", () => {
  for (const inches of [100, 110, 120, 135, 150]) {
    for (const plane of [0, 0.102, 0.2, 0.24]) {
      const rsp = resolveDefaultRsp({ screen: { visibleWidthInches: inches }, screenFrontPlaneM: plane || null, roomWidthM: ROOM_W });
      const expectedPlane = plane || 0.2; // unpublished plane falls back to the float depth, as the displayed RSP does
      near(rsp.y, expectedPlane + dist57(inches * IN));
      near(rsp.x, ROOM_W / 2);
    }
  }
});

test("it is the identical number the displayed RSP (computeEffectiveRsp) produces", () => {
  const screen = { visibleWidthInches: 120, floatDepthM: 0.2 };
  const shown = computeEffectiveRsp({ rspMode: "auto_from_screen", roomWidthM: ROOM_W, screenFrontPlaneM: 0.24, screenWidthM: 120 * IN });
  const seating = resolveDefaultRsp({ screen, screenFrontPlaneM: 0.24, roomWidthM: ROOM_W });
  assert.equal(seating.y, shown.effectiveRspY_m);
  assert.equal(seating.x, shown.effectiveRspX_m);
});

test("a manual screen-size override and a TV preset drive the RSP exactly as the display does", () => {
  const manual = { visibleWidthInches: 120, manualSize: { enabled: true, mode: "wh", widthM: 2.5, heightM: 1.4 } };
  near(resolveDefaultRsp({ screen: manual, screenFrontPlaneM: 0.2, roomWidthM: ROOM_W }).y, 0.2 + dist57(2.5));
  const tv = { tvPresetKey: "tv83", visibleWidthInches: 120 };
  near(resolveDefaultRsp({ screen: tv, screenFrontPlaneM: 0.2, roomWidthM: ROOM_W }).y, 0.2 + dist57(72.52 * IN));
});

test("the centre of three default seats sits exactly on the RSP, the others symmetrically either side", () => {
  const rsp = resolveDefaultRsp({ screen: { visibleWidthInches: 120 }, screenFrontPlaneM: 0.24, roomWidthM: ROOM_W });
  const placed = alignGeneratedSeats({ seats: defaultSeats(2.978), rowCentresM: [rsp.y], centreX: rsp.x, spacingX: SPACING });
  const [left, centre, right] = placed;
  near(centre.x, rsp.x); near(centre.y, rsp.y);
  near(rsp.x - left.x, SPACING); near(right.x - rsp.x, SPACING);
  assert.ok(placed.every((s) => s.y === rsp.y && s.priority === "secondary" && s.z === 1.2));
});

test("realignment is a no-op for an already aligned row (no needless state change)", () => {
  const rsp = resolveDefaultRsp({ screen: { visibleWidthInches: 120 }, screenFrontPlaneM: 0.24, roomWidthM: ROOM_W });
  const seats = defaultSeats(rsp.y);
  assert.equal(alignGeneratedSeats({ seats, rowCentresM: [rsp.y], centreX: rsp.x, spacingX: SPACING }), seats);
});

test("a deliberately placed seat marks the layout as no longer a pristine default", () => {
  const seats = defaultSeats(3);
  assert.equal(isGeneratedLayout(seats), true);
  assert.equal(isGeneratedLayout([...seats.slice(0, 2), { ...seats[2], positionSource: "user" }]), false);
  assert.equal(isGeneratedLayout([]), false);
});

test("the generator, the shared authority and the displayed RSP agree for different screen sizes", () => {
  for (const inches of [90, 120, 160]) {
    const rsp = resolveDefaultRsp({ screen: { visibleWidthInches: inches }, screenFrontPlaneM: 0.24, roomWidthM: ROOM_W });
    const row = alignGeneratedSeats({ seats: defaultSeats(2.5), rowCentresM: [rsp.y], centreX: rsp.x, spacingX: SPACING });
    near(row[1].y, 0.24 + dist57(inches * IN));
  }
});

test("seating generation no longer computes its own distance, and only pristine defaults follow the RSP", async () => {
  const hook = await fs.readFile(new URL("../src/components/hooks/useSeatingRebuild.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(hook, /distanceFor57_5FromWidth/);
  assert.match(hook, /resolveDefaultRsp/);
  // Realignment is gated on untouched, generated, auto-RSP, no manual offset.
  const gate = hook.slice(hook.indexOf("const stillPristine"), hook.indexOf("if (!stillPristine)"));
  for (const term of ["isGeneratedLayout", "userHasChangedSeatingSinceLoad", "didUserRequestResetRef", "auto_from_screen", "seatingBlockOffset"]) {
    assert.ok(gate.includes(term), `pristine gate must check ${term}`);
  }
  // It runs before, and so never alters, the saved-design preservation guard.
  assert.ok(hook.indexOf("INITIAL DEFAULT ↔ RSP ALIGNMENT") < hook.indexOf("LOADED-PROJECT PRESERVATION GUARD"));
  // The flag is only ever set when a layout is generated from nothing.
  assert.match(hook, /currentSeats\.length === 0 &&\s*!regenerateAll/);
});

test("the Room Designer MLP writer uses the same width authority as the displayed RSP", async () => {
  const page = await fs.readFile(new URL("../src/pages/RoomDesigner.jsx", import.meta.url), "utf8");
  assert.match(page, /const screenVisibleWidthM = resolveRspScreenWidthM\(_screen\);/);
});