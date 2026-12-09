// ADI seating-priority guidance: raised only when more than two seats are Primary
// AND real evidence shows no assessed arrangement meets the Primary criterion.
// Presentation only: no seat is reclassified and no criterion is exercised.
import test from "node:test";
import assert from "node:assert/strict";
const store = new Map();
globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
const {
  buildPrimarySeatingGuidance,
  guidanceSignature,
  hasGuidanceBeenShown,
  rememberGuidanceShown,
} = await import("@/components/room/bass/bda/primarySeatingGuidance");

const FREQS = Array.from({ length: 101 }, (_, i) => 20 + i);
const seat = (row, col, priority = "primary") => ({
  id: `seat-r${row}-c${col}`, rowNumber: row, x: col, y: row * 2, priority,
});
const sixSeats = () => [seat(1, 1), seat(1, 2), seat(1, 3), seat(2, 1), seat(2, 2), seat(2, 3)];

// Seats sit a constant offset (dB) from a flat RSP response.
function curves(offsets) {
  return {
    frequencies: FREQS,
    rsp: FREQS.map(() => 90),
    seats: Object.entries(offsets).map(([seatId, off]) => ({ seatId, priority: "primary", spl: FREQS.map(() => 90 + off) })),
  };
}

function option(quantity, offsets, { primaryFails = true, status = "not_recommended", ready = true } = {}) {
  const worst = Math.max(...Object.values(offsets));
  return {
    quantity, ready, evidenceKey: `k${quantity}`,
    qualificationCurves: curves(offsets),
    recommendation: {
      status,
      band: { startHz: 20, endHz: 120 },
      evidence: status === "unable" ? null : {
        limit: 6,
        p19: { deviationDb: 2, hz: 60, level: 1 },
        p20: { primary: { worstDb: worst, worstHz: 70 }, secondary: null },
        failures: primaryFails ? [{ parameter: "P20", group: "primary", valueDb: worst, hz: 70 }] : [],
      },
    },
  };
}

// Row 2 outer seats are consistently the limiting seats.
const OFFSETS = {
  "seat-r1-c1": 1.5, "seat-r1-c2": 0.5, "seat-r1-c3": 2.0,
  "seat-r2-c1": 9.0, "seat-r2-c2": 3.0, "seat-r2-c3": 8.0,
};
const failing = () => [option(1, OFFSETS), option(2, OFFSETS), option(4, OFFSETS)];

test("raised when six Primary seats and no arrangement meets the Primary criterion", () => {
  const g = buildPrimarySeatingGuidance(failing(), sixSeats());
  assert.ok(g);
  assert.equal(g.summary, "You currently have six Primary listening positions across two seating rows.");
  assert.equal(g.primaryCountWord, "six");
});

test("identifies the limiting seats and row, and proposes a focused Primary area before any treatment", () => {
  const g = buildPrimarySeatingGuidance(failing(), sixSeats());
  const text = g.advice.join(" ");
  assert.match(text, /Row 2 - Seat 1 and Row 2 - Seat 3 in Row 2/);
  assert.match(text, /Row 1 - Seat 1, Row 1 - Seat 2, Row 1 - Seat 3 and Row 2 - Seat 2/);
  assert.match(text, /would be classified as Secondary and would continue to be fully assessed/);
  assert.doesNotMatch(text, /Dirac|Trinnov|WaveForming/);
});

test("inline advisory text is compact and suggests seats only from per-seat evidence", () => {
  const g = buildPrimarySeatingGuidance(failing(), sixSeats());
  assert.equal(g.inlineSummary, "All six seats are currently Primary. Prioritising fewer seats may allow ADI to achieve better performance where it matters most.");
  assert.equal(g.suggestedSeats, "Row 1, seats 1, 2 and 3; Row 2, seat 2");
  const noCurves = failing().map((o) => ({ ...o, qualificationCurves: null }));
  const bare = buildPrimarySeatingGuidance(noCurves, sixSeats());
  assert.equal(bare.suggestedSeats, null);
});

test("not raised when a Primary criterion is met by any arrangement", () => {
  const options = [option(1, OFFSETS), option(2, { ...OFFSETS, "seat-r2-c1": 4, "seat-r2-c3": 4 }, { primaryFails: false })];
  assert.equal(buildPrimarySeatingGuidance(options, sixSeats()), null);
});

test("not raised for two or fewer Primary seats, even when the Primary criterion fails", () => {
  const seats = sixSeats().map((s, i) => (i < 2 ? s : { ...s, priority: "secondary" }));
  assert.equal(buildPrimarySeatingGuidance(failing(), seats), null);
});

test("not raised on insufficient evidence", () => {
  assert.equal(buildPrimarySeatingGuidance([], sixSeats()), null);
  assert.equal(buildPrimarySeatingGuidance([...failing(), option(4, OFFSETS, { status: "unable" })], sixSeats()), null);
  assert.equal(buildPrimarySeatingGuidance([option(1, OFFSETS, { ready: false })], sixSeats()), null);
});

test("never reclassifies seats", () => {
  const seats = sixSeats();
  const before = JSON.stringify(seats);
  buildPrimarySeatingGuidance(failing(), seats);
  assert.equal(JSON.stringify(seats), before);
});

test("a decision is remembered per project and engineering inputs; changed inputs raise it again", () => {
  const sig = guidanceSignature(failing(), sixSeats());
  assert.equal(hasGuidanceBeenShown("p1", sig), false);
  rememberGuidanceShown("p1", sig);
  assert.equal(hasGuidanceBeenShown("p1", sig), true);
  assert.equal(hasGuidanceBeenShown("p2", sig), false);
  const changed = sixSeats().map((s, i) => (i === 5 ? { ...s, priority: "secondary" } : s));
  assert.notEqual(guidanceSignature(failing(), changed), sig);
  assert.equal(hasGuidanceBeenShown("p1", guidanceSignature(failing(), changed)), false);
});