// Seat priority default and the "Which seats matter most?" helper.
// New seats start Secondary; existing priorities are never reset; the helper is
// offered once per new design and never assigns a Primary seat.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  resolveGeneratedSeatPriority, resolveSeatPriority, hasNoPrimarySeat,
} from "@/components/utils/seatPriorityAuthority";
import {
  allSeatsStartSecondary, hasPrimarySeat, shouldOfferSeatPriorityHelper,
} from "@/components/room/seatPriorityHelper/seatPriorityHelperLogic";

const seat = (id, priority) => ({ id, x: 1, y: 3, z: 1.2, ...(priority ? { priority } : {}) });
const offer = (o) => shouldOfferSeatPriorityHelper({
  seats: [seat("a", "secondary"), seat("b", "secondary")],
  projectId: "p1", seen: false, optedOut: false, preferenceLoaded: true, ...o,
});

test("a newly generated seat starts Secondary", () => {
  assert.equal(resolveGeneratedSeatPriority(undefined), "secondary");
});

test("an existing seat keeps its priority, including legacy seats with none stored", () => {
  assert.equal(resolveGeneratedSeatPriority(seat("a", "primary")), "primary");
  assert.equal(resolveGeneratedSeatPriority(seat("a", "secondary")), "secondary");
  assert.equal(resolveGeneratedSeatPriority(seat("a")), "primary");
  assert.equal(resolveSeatPriority(seat("a")), "primary"); // legacy resolution unchanged
});

test("regenerating seats (rows, spacing, room size) keeps manual priorities and defaults only added seats", () => {
  const before = [seat("seat-r1-c1", "primary"), seat("seat-r1-c2", "secondary"), seat("seat-r1-c3", "primary")];
  const byId = new Map(before.map((s) => [s.id, s]));
  const after = ["seat-r1-c1", "seat-r1-c2", "seat-r1-c3", "seat-r2-c1"]
    .map((id) => resolveGeneratedSeatPriority(byId.get(id)));
  assert.deepEqual(after, ["primary", "secondary", "primary", "secondary"]);
});

test("seat generation uses the generated-seat default at both rebuild sites and never a blanket reset", () => {
  const src = fs.readFileSync("src/components/hooks/useSeatingRebuild.jsx", "utf8");
  assert.equal((src.match(/priority: resolveGeneratedSeatPriority\(/g) || []).length, 2);
  assert.ok(!/priority: "primary"/.test(src));
});

test("no-Primary detection reports only; it assigns nothing", () => {
  const seats = [seat("a", "secondary"), seat("b", "secondary")];
  const snapshot = JSON.stringify(seats);
  assert.equal(hasNoPrimarySeat(seats), true);
  assert.equal(hasNoPrimarySeat([...seats, seat("c", "primary")]), false);
  assert.equal(hasNoPrimarySeat([seat("legacy")]), false); // legacy seat is Primary
  assert.equal(hasNoPrimarySeat([]), false);
  assert.equal(JSON.stringify(seats), snapshot);
});

test("helper is offered for a new design with every seat Secondary", () => {
  assert.equal(offer({}), true);
});

test("helper is never offered for existing or already-classified designs", () => {
  assert.equal(offer({ seats: [seat("a"), seat("b")] }), false); // legacy seats, no stored priority
  assert.equal(offer({ seats: [seat("a", "primary"), seat("b", "secondary")] }), false);
  assert.equal(offer({ seats: [] }), false);
  assert.equal(allSeatsStartSecondary([seat("a", "secondary"), seat("b")]), false);
  assert.equal(hasPrimarySeat([seat("a")]), true);
});

test("helper respects once-per-design, the user's opt-out, loading and read-only views", () => {
  assert.equal(offer({ seen: true }), false);
  assert.equal(offer({ optedOut: true }), false);
  assert.equal(offer({ preferenceLoaded: false }), false);
  assert.equal(offer({ readOnly: true }), false);
  assert.equal(offer({ projectId: null }), false);
});

test("seen state is remembered per design and the opt-out cache defaults to off", async () => {
  const mem = new Map();
  globalThis.window = { localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) } };
  // Loaded after the storage stand-in exists.
  const {
    hasSeenSeatPriorityHelper, markSeatPriorityHelperSeen, readCachedHelperOptOut,
  } = await import("@/components/room/seatPriorityHelper/seatPriorityHelperStore");
  assert.equal(hasSeenSeatPriorityHelper("p1"), false);
  markSeatPriorityHelperSeen("p1");
  assert.equal(hasSeenSeatPriorityHelper("p1"), true);
  assert.equal(hasSeenSeatPriorityHelper("p2"), false);
  assert.equal(readCachedHelperOptOut(), false);
  delete globalThis.window;
});

test("room dimensions play no part in offering the helper", () => {
  const logic = fs.readFileSync("src/components/room/seatPriorityHelper/seatPriorityHelperLogic.js", "utf8");
  assert.ok(!logic.includes("roomDimensionsEstablished") && !logic.includes("dimsDifferFromGeneric"));
  const panel = fs.readFileSync("src/components/roomdesigner/RoomDesignerControlsPanel.jsx", "utf8");
  assert.ok(!panel.includes("dimensionsEstablished") && !panel.includes("startingDimsRef"));
  const helper = fs.readFileSync("src/components/room/seatPriorityHelper/SeatPriorityHelper.jsx", "utf8");
  assert.ok(!helper.includes("dimensionsEstablished") && !helper.includes("openedWithDimensions"));
});

test("seats generated while the menu is already open surface the helper", () => {
  const helper = fs.readFileSync("src/components/room/seatPriorityHelper/SeatPriorityHelper.jsx", "utf8");
  assert.ok(helper.includes("if (eligible && seatingOpen && !latched) setLatched(true)"));
  assert.equal(offer({ seats: [] }), false);
  assert.equal(offer({}), true); // the same inputs with seats present now qualify
});

test("the helper is a pop-up timed by the Seating Layout menu, not an inline panel", () => {
  const helper = fs.readFileSync("src/components/room/seatPriorityHelper/SeatPriorityHelper.jsx", "utf8");
  assert.ok(helper.includes("seatingOpen"));
  assert.ok(helper.includes("createPortal"));
  const panel = fs.readFileSync("src/components/roomdesigner/RoomDesignerControlsPanel.jsx", "utf8");
  assert.ok(panel.includes("seatingOpen={seatingOpen}"));
});

test("the pop-up draws an illustrative row of four seats in the plan-view oval symbol, independent of the real seats", () => {
  const helper = fs.readFileSync("src/components/room/seatPriorityHelper/SeatPriorityHelper.jsx", "utf8");
  assert.ok(helper.includes("<SeatPriorityIllustration />"));
  const art = fs.readFileSync("src/components/room/seatPriorityHelper/SeatPriorityIllustration.jsx", "utf8");
  assert.ok(art.includes("<ellipse"));
  assert.ok(art.includes("[false, true, true, false]"), "outer Secondary, central two Primary");
  assert.ok(art.includes("RX_RATIO = 0.10") && art.includes("RY_RATIO = 0.125"), "plan-view oval proportions");
  assert.ok(art.includes("#4A230F") && art.includes("PRIMARY_STROKE = 3") && art.includes("SECONDARY_STROKE = 1"));
  assert.ok(!art.includes("resolveSeatPriority") && !art.includes("seatPriorityAuthority") && !art.includes("function SeatPriorityIllustration({"), "never reads or changes the real seats");
  const plan = fs.readFileSync("src/components/room/rv/render/RvSeatLayer.jsx", "utf8");
  assert.ok(plan.includes("RX_M = 0.10") && plan.includes("RY_M = 0.125"), "illustration matches the plan seat proportions");
});

test("the helper has no seat-selection UI of its own and the main action reuses the existing controls", () => {
  const src = fs.readFileSync("src/components/room/seatPriorityHelper/SeatPriorityHelper.jsx", "utf8");
  assert.ok(src.includes("requestReviewPrimarySeating"));
  assert.ok(!src.includes("toggleSeatPriority"));
  assert.ok(!src.includes("setSeatingPositions"));
  assert.ok(src.includes("Which seats matter most?"));
  assert.ok(src.includes("Don't show this helper again"));
});