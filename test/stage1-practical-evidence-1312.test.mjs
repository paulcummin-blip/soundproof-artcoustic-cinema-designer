// Practical placement evidence (adi-practical-2) keeps parity with the findings demonstrated by the
// curve-level investigation of test 13/12 (geometry fingerprint stage1:v1:7f7050c6a52b2bb0).
import test from "node:test";
import assert from "node:assert/strict";
import { evidenceFor, curvesFor } from "../experiments/stage1-practical/parity1312.mjs";
import { comparePracticalEvidence, describePracticalDifferences } from "../src/components/room/bass/bda/stage1PracticalJudgement.js";
import { PRACTICAL_EVIDENCE_VERSION } from "../src/components/room/bass/bda/stage1PracticalEvidence.js";

const two = evidenceFor(2);
const four = evidenceFor(4);
const near = (a, b, tol = 0.06) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("the fixtures keep every occupied seat, both priorities and the RSP at full band resolution", () => {
  for (const q of [2, 4]) {
    const c = curvesFor(q);
    assert.equal(c.seats.length, 7);
    assert.equal(c.seats.filter((s) => s.priority === "primary").length, 3);
    assert.equal(c.frequencies.length, 83);
    assert.equal(c.rsp.length, 83);
  }
  assert.equal(PRACTICAL_EVIDENCE_VERSION, "adi-practical-2");
});

test("low-frequency occupied-seat spread matches the demonstrated 3.78 to 1.98 dB (mean) and 7.66 to 4.36 dB (worst)", () => {
  near(two.consistency.occupied.meanDb, 3.78);
  near(two.consistency.occupied.maxDb, 7.66);
  near(four.consistency.occupied.meanDb, 1.98);
  near(four.consistency.occupied.maxDb, 4.36);
});

test("both layouts show the shared depression around 25-48 Hz", () => {
  for (const e of [two, four]) {
    assert.ok(e.foundationShared.hz >= 30 && e.foundationShared.hz <= 46);
    assert.ok(e.foundationShared.startHz >= 25 && e.foundationShared.endHz <= 48);
    assert.ok(e.foundationShared.depthDb > 3);
  }
});

test("the approved criterion finds upper-bass cancellations in both layouts, including the outside rear seats", () => {
  for (const evidence of [two, four]) {
    const f = evidence.findings.filter((x) => x.region === "upperBass");
    assert.equal(f.length, 1);
    assert.ok(f[0].seatIds.includes("seat-r2-c1") && f[0].seatIds.includes("seat-r2-c4"));
    assert.deepEqual(new Set(f[0].priorities), new Set(["primary", "secondary"]));
    assert.ok(f[0].hz >= 105 && f[0].hz <= 116 && f[0].depthDb >= 6 && f[0].widthHz >= 10);
  }
});

test("both strengths and weaknesses of each arrangement are recognised, none forced", () => {
  const c = comparePracticalEvidence(two, four, 2);
  assert.equal(c.consistency.state, "stronger");
  assert.equal(c.foundation.state, "comparable");
  assert.equal(c.upperBass.state, "weaker");
  assert.equal(c.seats.secondary.upperBass.state, "weaker");
  assert.equal(c.seats.secondary.foundation.state, "stronger");
  const d = describePracticalDifferences(two, four, 2);
  assert.ok(d.strengths.some((s) => s.id === "consistency"));
  assert.ok(d.concerns.some((s) => s.id === "upperBass"));
  assert.ok(!d.concerns.some((s) => s.id.startsWith("cancellation")), "the overlapping significant dip is not unique to four subs");
});

test("the evidence reads curves only: the inputs are not altered", () => {
  const c = curvesFor(4);
  const before = JSON.stringify(c);
  evidenceFor(4);
  assert.equal(JSON.stringify(curvesFor(4)), before);
});