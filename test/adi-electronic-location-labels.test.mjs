// Presentation-only validation of physical-location labels for the ADI electronic rows.
// Rows come from the real changedSettings() so the label/value text is the production text.
import test from "node:test";
import assert from "node:assert/strict";
import { changedSettings } from "../src/components/room/bass/optimiseWorkflow/electronicApplication.js";
import { formatElectronicRowsByLocation } from "../src/components/room/bass/optimiseWorkflow/electronicRowLocationLabels.js";

const ROOM = { widthM: 4, lengthM: 6 };
const sub = (id, x, y, extra = {}) => ({ id, model: "SUB2-12", enabled: true, position: { x, y }, delayMs: 0, gainDb: 0, phaseControlDeg: 0, polarity: 1, ...extra });
const receiptFor = (beforeSubs, afterSubs, dims = ROOM) => ({
  before: { instances: beforeSubs }, after: { instances: afterSubs }, physicalContext: { roomDims: dims },
});
const run = (beforeSubs, patch, opts, dims) => {
  const afterSubs = beforeSubs.map((s) => ({ ...s, ...(patch[s.id] || {}) }));
  const rows = changedSettings({ instances: beforeSubs }, { instances: afterSubs });
  const byField = (name) => rows.filter((r) => r.label.endsWith(name));
  return { rows, byField, receipt: receiptFor(beforeSubs, afterSubs, dims), out: (list) => formatElectronicRowsByLocation(list, receiptFor(beforeSubs, afterSubs, dims), opts) };
};
const old = (rows) => rows.map(({ label, from, to }) => label + "  " + from + " → " + to);

// ── Four subs: front pair + rear pair ───────────────────────────────────────
const four = [sub("a", 1, 0.1), sub("b", 3, 0.1), sub("c", 1, 5.9), sub("d", 3, 5.9)];

test("4 subs: identical change on each wall is grouped, arrows and units kept", () => {
  const t = run(four, { a: { gainDb: -1 }, b: { gainDb: -1 }, c: { gainDb: -2 }, d: { gainDb: -2 } });
  assert.deepEqual(t.out(t.byField("Gain")), [
    "Front subs · Gain  0 dB → -1 dB",
    "Rear subs · Gain  0 dB → -2 dB",
  ]);
});

test("4 subs: differing settings are named by physical location", () => {
  const t = run(four, { a: { delayMs: 2 }, b: { delayMs: 3 }, c: { delayMs: 2 }, d: { delayMs: 2 } });
  assert.deepEqual(t.out(t.byField("Delay")), [
    "Front Left · Delay  0 ms → 2 ms",
    "Front Right · Delay  0 ms → 3 ms",
    "Rear subs · Delay  0 ms → 2 ms",
  ]);
});

test("4 subs: only part of a wall changed is NOT presented as the whole wall", () => {
  const t = run(four, { a: { gainDb: -1 } });
  assert.deepEqual(t.out(t.byField("Gain")), ["Front Left · Gain  0 dB → -1 dB"]);
});

test("4 subs: phase and polarity group independently", () => {
  const t = run(four, { c: { phaseControlDeg: 90, polarity: -1 }, d: { phaseControlDeg: 90, polarity: -1 } });
  assert.deepEqual(t.out([...t.byField("Phase"), ...t.byField("Polarity")]), [
    "Rear subs · Phase  0° → 90°",
    "Rear subs · Polarity  Normal → Inverted",
  ]);
});

// ── Two subs ────────────────────────────────────────────────────────────────
test("2 subs on opposite walls: each is its own wall, named by location", () => {
  const two = [sub("a", 1, 0.1), sub("b", 3, 5.9)];
  const t = run(two, { a: { gainDb: -1 }, b: { gainDb: -1 } });
  assert.deepEqual(t.out(t.byField("Gain")), ["Front Left · Gain  0 dB → -1 dB", "Rear Right · Gain  0 dB → -1 dB"]);
});

test("2 subs on the same wall with identical change are grouped", () => {
  const two = [sub("a", 1, 0.1), sub("b", 3, 0.1)];
  const t = run(two, { a: { delayMs: 1.5 }, b: { delayMs: 1.5 } });
  assert.deepEqual(t.out(t.byField("Delay")), ["Front subs · Delay  0 ms → 1.5 ms"]);
});

// ── Three subs ──────────────────────────────────────────────────────────────
test("3 subs (front centre + rear pair): singleton named by place, rear pair grouped", () => {
  const three = [sub("a", 2, 0.1), sub("b", 1, 5.9), sub("c", 3, 5.9)];
  const t = run(three, { a: { gainDb: -3 }, b: { gainDb: -1 }, c: { gainDb: -1 } });
  assert.deepEqual(t.out(t.byField("Gain")), ["Front centre · Gain  0 dB → -3 dB", "Rear subs · Gain  0 dB → -1 dB"]);
});

test("labels follow saved positions, never the Sub N number", () => {
  // Same layout as above, but the array order is rear-first: Sub 1 is a REAR sub.
  const three = [sub("b", 1, 5.9), sub("c", 3, 5.9), sub("a", 2, 0.1)];
  const t = run(three, { a: { gainDb: -3 }, b: { gainDb: -1 }, c: { gainDb: -1 } });
  assert.match(t.rows[0].label, /^Sub 1 /);
  assert.deepEqual(t.out(t.byField("Gain")), ["Rear subs · Gain  0 dB → -1 dB", "Front centre · Gain  0 dB → -3 dB"]);
});

// ── Ambiguous: existing labels retained ─────────────────────────────────────
test("ambiguous: sub on the room's mid-line keeps its existing label", () => {
  const amb = [sub("a", 1, 3), sub("b", 3, 5.9)];
  const t = run(amb, { a: { gainDb: -1 }, b: { gainDb: -2 } });
  assert.deepEqual(t.out(t.byField("Gain")), ["Sub 1 · Gain  0 dB → -1 dB", "Rear Right · Gain  0 dB → -2 dB"]);
});

test("ambiguous: two subs that share the same place are not given the same name", () => {
  const amb = [sub("a", 1, 0.1), sub("b", 1.005, 0.1), sub("c", 3, 5.9)];
  const t = run(amb, { a: { gainDb: -1 }, b: { gainDb: -2 }, c: { gainDb: -3 } });
  assert.deepEqual(t.out(t.byField("Gain")), [
    "Sub 1 · Gain  0 dB → -1 dB", "Sub 2 · Gain  0 dB → -2 dB", "Rear Right · Gain  0 dB → -3 dB",
  ]);
});

test("ambiguous: missing receipt, room size, positions or non-front screen wall leave rows untouched", () => {
  const t = run(four, { a: { gainDb: -1 }, b: { gainDb: -1 } });
  const expected = old(t.byField("Gain"));
  assert.deepEqual(formatElectronicRowsByLocation(t.byField("Gain"), null), expected);
  assert.deepEqual(t.out(t.byField("Gain")).length, 1); // sanity: normal path groups
  assert.deepEqual(run(four, { a: { gainDb: -1 }, b: { gainDb: -1 } }, {}, { widthM: 0, lengthM: 6 }).out(t.byField("Gain")), expected);
  assert.deepEqual(run(four, { a: { gainDb: -1 }, b: { gainDb: -1 } }, { screenWall: "back" }).out(t.byField("Gain")), expected);
  const noPos = four.map((s) => ({ ...s, position: undefined }));
  const t2 = run(noPos, { a: { gainDb: -1 } });
  assert.deepEqual(t2.out(t2.byField("Gain")), old(t2.byField("Gain")));
});

test("ambiguous: a row whose values do not match the receipt source is never relabelled", () => {
  const t = run(four, { a: { gainDb: -1 }, b: { gainDb: -1 } });
  const tampered = t.byField("Gain").map((r, i) => (i === 0 ? { ...r, to: "-9 dB" } : r));
  assert.deepEqual(t.out(tampered), old(tampered));
});

test("non-electronic rows (crossover) are left exactly as they were", () => {
  const rows = [{ label: "Speaker high-pass", from: "80 Hz", to: "90 Hz" }];
  assert.deepEqual(formatElectronicRowsByLocation(rows, receiptFor(four, four)), old(rows));
});

test("disabled subs are ignored when numbering, matching changedSettings()", () => {
  const withDisabled = [sub("x", 1, 0.1, { enabled: false }), sub("a", 1, 0.1), sub("b", 3, 0.1)];
  const t = run(withDisabled, { a: { gainDb: -1 }, b: { gainDb: -1 } });
  assert.match(t.rows[0].label, /^Sub 1 /);
  assert.deepEqual(t.out(t.byField("Gain")), ["Front subs · Gain  0 dB → -1 dB"]);
});