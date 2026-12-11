// primaryLedSelector.js
// ---------------------------------------------------------------------------
// The Primary-led selector: one shared, pure implementation.
//
// It reads ONLY occupied-seat summaries (no RSP input exists here) and applies
// the benchmarked ordered set operation:
//
//   1. Discard ineligible rows.
//   2. If any eligible row passes every seat, discard every limited row.
//      Otherwise retain rows within 1 dB of the smallest worst all-seat
//      departure, then retain only the lowest count outside ±5 dB.
//   3. Narrow by Primary worst, RMS, spread, then Secondary worst, RMS, spread.
//      At each of these six steps the best is recalculated AMONG SURVIVORS and
//      rows within best + 1 dB + 1e-9 are retained.
//   4. Give equal simple preference to `auto` and verified `saved`, then prefer
//      the incumbent geometry.
//   5. Break remaining ties by exact (Primary worst, Secondary worst, Primary
//      RMS), smallest first. A full tie preserves original enumeration order.
//
// The 1 dB margin is a decision-resolution trial. It never excuses a 5.01 dB
// seat, never widens the ±5 dB screen and never makes an unassessable row a
// fallback.
// ---------------------------------------------------------------------------

import {
  PRACTICAL_TIE_MARGIN_DB,
  TIE_EPSILON_DB,
  SIMPLE_RECIPE_NAMES,
} from "./primaryLedConstants";

/**
 * Reduce one assessed confirmation to the selector's row summary.
 * @param {object} row { id, layoutKey, recipeName, incumbent, assessment }
 */
export function summariseRow(row) {
  const a = row.assessment;
  if (!a?.eligible) return { ...row, good: false };
  return {
    ...row,
    good: true,
    P: [a.primary.worstDb, a.primary.rmsDb, a.primary.spreadDb],
    S: [a.secondary.worstDb, a.secondary.rmsDb, a.secondary.spreadDb],
    n: a.outsideCount,
    w: Math.max(a.primary.worstDb, a.secondary.worstDb),
  };
}

/**
 * @param {Array} items summarised rows in stable enumeration order
 * @param {number} [tie] practical tie margin (dB)
 * @returns {object|null} the selected row, or null when no row is eligible
 */
export function selectPrimaryLedRow(items, tie = PRACTICAL_TIE_MARGIN_DB) {
  if (!Array.isArray(items) || !items.length) return null;
  let survivors = items.filter((item) => item.good);
  if (!survivors.length) return null;

  const narrow = (measure, delta = tie) => {
    const best = Math.min(...survivors.map(measure));
    survivors = survivors.filter((item) => measure(item) <= best + delta + TIE_EPSILON_DB);
  };

  if (survivors.some((item) => item.n === 0)) {
    survivors = survivors.filter((item) => item.n === 0);
  } else {
    narrow((item) => item.w);
    narrow((item) => item.n, 0);
  }
  for (const group of ["P", "S"]) {
    for (const index of [0, 1, 2]) narrow((item) => item[group][index]);
  }
  narrow((item) => (SIMPLE_RECIPE_NAMES.includes(item.recipeName) ? 0 : 1), 0);
  narrow((item) => (item.incumbent ? 0 : 1), 0);

  // min() by (Primary worst, Secondary worst, Primary RMS); the first of an
  // exact tie in enumeration order wins.
  return survivors.reduce((best, item) => {
    for (const [a, b] of [[item.P[0], best.P[0]], [item.S[0], best.S[0]], [item.P[1], best.P[1]]]) {
      if (a < b) return item;
      if (a > b) return best;
    }
    return best;
  });
}

/** Classify the selected row for the caller. */
export function classifySelection(selected) {
  if (!selected) return "unavailable";
  return selected.n === 0 ? "passing" : "limited";
}