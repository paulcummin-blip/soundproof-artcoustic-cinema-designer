// test/integer-grading-policy.test.mjs
//
// Formal proof tests for the Sound Proof integer grading policy.
//
// Policy:
//   - Lower-is-better (P19/P20/P18 deviation/tolerance): FLOOR before display and grading.
//   - Higher-is-better (P14/SPL/output capability): CEIL before display and grading.
//
// Run: node --import ./test/_alias-register.mjs test/integer-grading-policy.test.mjs

import test from "node:test";
import assert from "node:assert/strict";

import { floorBassDeviation, gradeP19, gradeP20 } from "@/components/utils/rp22/bassGradingAuthority";
import { gradeP14Minimum, gradeP14Recommended, gradeP14ForBasis } from "@/components/utils/p14CapabilityAuthority";
import { ceilSplDisplayValue, formatSplDisplay } from "@/components/utils/splDisplayFormatter";
import { resolveRp22DesignValue } from "@/components/utils/rp22/resolveRp22DesignValue";

// Whole absolute dB, with the existing inclusive level limits preserved.
for (const [raw, rounded, p19, p20] of [
  [0, 0, 4, 4], [2.998, 2, 4, 4], [3.0, 3, 4, 4],
  [3.049, 3, 4, 4], [3.999, 3, 4, 4], [4, 4, 3, 3],
  [4.999, 4, 3, 3], [5, 5, 2, 2], [5.3, 5, 2, 2],
  [5.9, 5, 2, 2], [5.999999, 5, 2, 2], [6, 6, 1, 1],
  [6.999, 6, 1, 1], [7, 7, 0, 1], [12.8, 12, 0, 1],
]) {
  test(`P19/P20: ±${raw} → ${rounded} dB, ranks ${p19}/${p20}`, () => {
    for (const magnitude of [raw, -raw]) {
      assert.equal(floorBassDeviation(magnitude), rounded);
      assert.equal(gradeP19(magnitude), p19);
      assert.equal(gradeP20(magnitude), p20);
      assert.equal(resolveRp22DesignValue(19, magnitude), rounded);
      assert.equal(resolveRp22DesignValue(20, magnitude), rounded);
    }
  });
}
test("Missing deviation cannot establish L4", () => {
  for (const v of [null, undefined, "", NaN, Infinity]) {
    assert.equal(gradeP19(v), null);
    assert.equal(gradeP20(v), null);
  }
});

// ── P14 / SPL CEIL TESTS (higher-is-better) ─────────────────────────────

test("P14 ceil: 110.000 remains 110 dB", () => {
  assert.equal(ceilSplDisplayValue(110.000), 110);
  assert.equal(gradeP14Minimum(110.000), 1); // 110 >= 109 → L1
});

test("P14 ceil: 110.001 becomes 111 dB", () => {
  assert.equal(ceilSplDisplayValue(110.001), 111);
  assert.equal(gradeP14Minimum(110.001), 1); // ceiled 111 >= 109 → L1
});

test("P14 ceil: 110.4 becomes 111 dB", () => {
  assert.equal(ceilSplDisplayValue(110.4), 111);
  assert.equal(gradeP14Minimum(110.4), 1); // ceiled 111 >= 109 → L1
});

test("P14 ceil: 110.9 becomes 111 dB", () => {
  assert.equal(ceilSplDisplayValue(110.9), 111);
  assert.equal(gradeP14Minimum(110.9), 1); // ceiled 111 >= 109 → L1
});

test("P14 ceil: 108.999 becomes 109 dB (crosses L1 threshold)", () => {
  assert.equal(ceilSplDisplayValue(108.999), 109);
  assert.equal(gradeP14Minimum(108.999), 1); // ceiled 109 >= 109 → L1 (was FAIL without ceil)
});

test("P14 ceil: 108.000 remains 108 dB (stays FAIL)", () => {
  assert.equal(ceilSplDisplayValue(108.000), 108);
  assert.equal(gradeP14Minimum(108.000), 0); // 108 < 109 → FAIL
});

test("P14 recommended ceil: 113.999 becomes 114 dB (crosses L1 threshold)", () => {
  assert.equal(ceilSplDisplayValue(113.999), 114);
  assert.equal(gradeP14Recommended(113.999), 1); // ceiled 114 >= 114 → L1
});

test("P14 recommended ceil: 113.000 remains 113 dB (stays FAIL)", () => {
  assert.equal(ceilSplDisplayValue(113.000), 113);
  assert.equal(gradeP14Recommended(113.000), 0); // 113 < 114 → FAIL
});

test("formatSplDisplay ceils fractional SPL", () => {
  assert.equal(formatSplDisplay(110.4), "111 dBC");
  assert.equal(formatSplDisplay(110.9), "111 dBC");
  assert.equal(formatSplDisplay(110.000), "110 dBC");
});

// ── resolveRp22DesignValue consistency ───────────────────────────────────

test("resolveRp22DesignValue floors P18 Hz (lower-is-better)", () => {
  assert.equal(resolveRp22DesignValue(18, 22.884), 22);
  assert.equal(resolveRp22DesignValue(18, 22.000), 22);
});

test("resolveRp22DesignValue ceils P14 (higher-is-better)", () => {
  assert.equal(resolveRp22DesignValue(14, 110.000), 110);
  assert.equal(resolveRp22DesignValue(14, 110.001), 111);
  assert.equal(resolveRp22DesignValue(14, 110.4), 111);
  assert.equal(resolveRp22DesignValue(14, 110.9), 111);
});

test("resolveRp22DesignValue ceils P12/P13 (higher-is-better)", () => {
  assert.equal(resolveRp22DesignValue(12, 100.4), 101);
  assert.equal(resolveRp22DesignValue(13, 100.9), 101);
});