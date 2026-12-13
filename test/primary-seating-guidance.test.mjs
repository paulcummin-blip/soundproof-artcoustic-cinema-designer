// ADI seating-priority guidance correction. The designer's Primary seats are
// intentional requirements: ADI never recommends retaining fewer of them, never
// separates a mirrored pair, and displays nothing unless an improvement has been
// evaluated (the Stage 1 assessment evaluates none). Per-seat evidence is kept.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const {
  buildPrimarySeatingGuidance,
  primarySeatDiagnostics,
  mirroredSeatPairs,
  noArrangementMeetsPrimary,
  REVIEW_PRIMARY_SEATING_EVENT,
  requestReviewPrimarySeating,
} = await import("@/components/room/bass/bda/primarySeatingGuidance");

const FREQS = Array.from({ length: 101 }, (_, i) => 20 + i);
const ROOM_WIDTH = 4.5;
const seat = (id, x, y, priority) => ({ id, rowNumber: Number(id.match(/r(\d+)/)[1]), x, y, priority });

// The reported design: Row 1 seat 2 (centre) and the symmetrical Row 2 pair
// (seats 2 and 3) are Primary; the remaining seats are Secondary.
const seats = () => [
  seat("seat-r1-c1", 1.5, 2, "secondary"), seat("seat-r1-c2", 2.25, 2, "primary"), seat("seat-r1-c3", 3.0, 2, "secondary"),
  seat("seat-r2-c1", 0.9, 4, "secondary"), seat("seat-r2-c2", 1.7, 4, "primary"),
  seat("seat-r2-c3", 2.8, 4, "primary"), seat("seat-r2-c4", 3.6, 4, "secondary"),
];

function option(quantity, offsets) {
  const worst = Math.max(...Object.values(offsets));
  return {
    quantity, ready: true, evidenceKey: `k${quantity}`,
    qualificationCurves: {
      frequencies: FREQS,
      rsp: FREQS.map(() => 90),
      seats: Object.entries(offsets).map(([seatId, off]) => ({ seatId, spl: FREQS.map(() => 90 + off) })),
    },
    recommendation: {
      status: "not_recommended", band: { startHz: 20, endHz: 120 },
      evidence: {
        limit: 6, p19: { deviationDb: 2, hz: 60, level: 1 },
        p20: { primary: { worstDb: worst, worstHz: 70 }, secondary: null },
        failures: [{ parameter: "P20", group: "primary", valueDb: worst, hz: 70 }],
      },
    },
  };
}

// The symmetrical rear pair differs by only 0.1 dB, straddling the 6 dB limit:
// the previous logic called one of them "limiting" and proposed dropping it.
const OFFSETS = {
  "seat-r1-c1": 2, "seat-r1-c2": 1, "seat-r1-c3": 2,
  "seat-r2-c1": 3, "seat-r2-c2": 5.95, "seat-r2-c3": 6.05, "seat-r2-c4": 3,
};
const failing = () => [option(1, OFFSETS), option(2, OFFSETS), option(4, OFFSETS)];

test("the three-Primary-seat design with a symmetrical rear pair is never advised to drop a seat", () => {
  assert.equal(noArrangementMeetsPrimary(failing()), true, "the Primary criterion really does fail here");
  assert.equal(buildPrimarySeatingGuidance(failing(), seats()), null);
});

test("no guidance is produced for any seating or evidence, so nothing is displayed", () => {
  assert.equal(buildPrimarySeatingGuidance([], seats()), null);
  const all = seats().map((s) => ({ ...s, priority: "primary" }));
  assert.equal(buildPrimarySeatingGuidance(failing(), all), null);
  assert.equal(buildPrimarySeatingGuidance(failing(), seats().slice(0, 2)), null);
});

test("seats are never reclassified", () => {
  const before = JSON.stringify(seats());
  const live = seats();
  buildPrimarySeatingGuidance(failing(), live);
  primarySeatDiagnostics(failing(), live, ROOM_WIDTH);
  assert.equal(JSON.stringify(live), before);
});

test("mirrored seat pairs are recognised, in the room and within a row", () => {
  const primary = seats().filter((s) => s.priority === "primary");
  const pairs = mirroredSeatPairs(primary, ROOM_WIDTH);
  assert.equal(pairs.length, 1);
  assert.deepEqual(pairs[0].map((s) => s.id).sort(), ["seat-r2-c2", "seat-r2-c3"]);
  assert.equal(mirroredSeatPairs(primary).length, 1, "row midpoint also finds the pair when the room width is unknown");
  assert.equal(mirroredSeatPairs([seat("seat-r1-c1", 1, 2, "primary"), seat("seat-r1-c2", 2, 2, "primary")], ROOM_WIDTH).length, 0);
});

test("per-seat engineering evidence is retained, with the mirrored pair kept together", () => {
  const diag = primarySeatDiagnostics(failing(), seats(), ROOM_WIDTH);
  assert.equal(diag.limit, 6);
  assert.deepEqual(diag.seats.map((s) => s.seatId).sort(), ["seat-r1-c2", "seat-r2-c2", "seat-r2-c3"]);
  const c2 = diag.seats.find((s) => s.seatId === "seat-r2-c2");
  const c3 = diag.seats.find((s) => s.seatId === "seat-r2-c3");
  assert.equal(c2.mirroredPartnerId, "seat-r2-c3");
  assert.equal(c3.mirroredPartnerId, "seat-r2-c2");
  assert.equal(diag.seats.find((s) => s.seatId === "seat-r1-c2").mirroredPartnerId, null);
  assert.equal(diag.mirroredPairs.length, 1);
  assert.ok(Math.abs(diag.mirroredPairs[0].meanDifferenceDb - 0.1) < 1e-6, "the pair differs by 0.1 dB, which is not a reason to separate it");
  assert.equal(primarySeatDiagnostics(failing().map((o) => ({ ...o, qualificationCurves: null })), seats(), ROOM_WIDTH), null);
});

test("the Review Primary seating navigation used by the helper and manual controls is preserved", () => {
  assert.equal(REVIEW_PRIMARY_SEATING_EVENT, "soundproof:review-primary-seating");
  assert.equal(typeof requestReviewPrimarySeating, "function");
  for (const file of [
    "src/components/room/seatPriorityHelper/SeatPriorityHelper.jsx",
    "src/components/room/bass/bda/NoPrimarySeatsPrompt.jsx",
    "src/components/room/bass/optimiserPlan/AdiSeatingAlternatives.jsx",
  ]) assert.match(fs.readFileSync(file, "utf8"), /requestReviewPrimarySeating/, file);
  assert.match(fs.readFileSync("src/components/roomdesigner/RoomDesignerControlsPanel.jsx", "utf8"), /REVIEW_PRIMARY_SEATING_EVENT/);
});

test("the advisory is no longer mounted in the Stage 1 layout cards", () => {
  assert.equal(fs.existsSync("src/components/room/bass/bda/PrimarySeatingAdvisory.jsx"), false);
  const cards = fs.readFileSync("src/components/room/bass/bda/Stage1LayoutCards.jsx", "utf8");
  assert.doesNotMatch(cards, /PrimarySeatingAdvisory/);
  assert.match(cards, /NoPrimarySeatsPrompt/, "the no-Primary-seats prompt is untouched");
});