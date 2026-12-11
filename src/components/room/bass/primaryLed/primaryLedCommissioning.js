// primaryLedCommissioning.js
// ---------------------------------------------------------------------------
// Commission a fixed-quantity comparison set and return ONE verdict.
//
// 1. every admitted layout is commissioned with the normal recipe set
//    (optionally plus the diagnostic bank probes on named geometries),
// 2. rows keep a stable layout/recipe order independent of worker completion,
// 3. the selector chooses the row from occupied-seat summaries alone,
// 4. the verdict is only assigned once the WHOLE set has been confirmed: a
//    skipped worker, stale record or missing seat is incomplete evidence, never
//    an exhaustive failure and never a pass.
//
// `evaluateLayout` is injected so the same orchestration runs in-thread (tests,
// the five-room replay) and through the existing bounded worker queue.
// ---------------------------------------------------------------------------

import { evaluateLayoutRows } from "./primaryLedEvaluation";
import { buildNormalRecipes, buildProbeRecipes, bindSavedVector } from "./primaryLedRecipes";
import { selectPrimaryLedRow, classifySelection } from "./primaryLedSelector";
import { seatsOutsideScreen, limitingSeat } from "./occupiedSeatAssessment";
import { OUTCOME, SEARCH_SCOPE } from "./primaryLedConstants";

export function recipesForLayout(layout, run, probeKeys) {
  const hasSavedVector = bindSavedVector(run.savedEffectiveTuning, layout.sources) !== null;
  const recipes = buildNormalRecipes({ hasSavedVector, alternateAvailable: Boolean(run.integration.alternateCrossover) });
  if (probeKeys?.has(layout.key)) recipes.push(...buildProbeRecipes());
  return recipes;
}

const inThread = async ({ layout, run, recipes, includeCurves }) => evaluateLayoutRows({ layout, run, recipes, includeCurves });

/**
 * @param {object} p
 * @param {Array}  p.layouts      admitted layouts in stable enumeration order
 *                                (`incumbent` flagged on the incumbent geometry)
 * @param {object} p.run          frozen run context
 * @param {Set<string>} [p.probeKeys] layout keys that also receive bank probes
 * @param {Function} [p.evaluateLayout] async ({layout, run, recipes, includeCurves}) => result
 * @param {number} [p.concurrency]
 * @param {Function} [p.isCancelled]
 * @param {Function} [p.onProgress] ({done,total})
 * @param {string} [p.scope]       SEARCH_SCOPE value to disclose
 */
export async function commissionComparisonSet({
  layouts, run, probeKeys = null, evaluateLayout = inThread, concurrency = 1,
  isCancelled = () => false, onProgress = null, scope = SEARCH_SCOPE.SHORTLIST,
}) {
  const results = new Array(layouts.length);
  let cursor = 0;
  let done = 0;
  const worker = async () => {
    while (cursor < layouts.length && !isCancelled()) {
      const index = cursor++;
      const layout = layouts[index];
      results[index] = await evaluateLayout({ layout, run, recipes: recipesForLayout(layout, run, probeKeys), includeCurves: false });
      done += 1;
      if (onProgress) onProgress({ done, total: layouts.length });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  if (isCancelled()) return { outcome: OUTCOME.INCOMPLETE, reason: "cancelled", rows: [], counts: countsOf(layouts, results), scope };

  const counts = countsOf(layouts, results);
  const rows = results.flatMap((result) => result?.rows || []);
  if (counts.incomplete > 0) {
    return { outcome: OUTCOME.INCOMPLETE, reason: "incomplete-evidence", rows, counts, scope };
  }
  const selected = selectPrimaryLedRow(rows);
  const verdict = classifySelection(selected);
  if (!selected) return { outcome: OUTCOME.UNAVAILABLE, reason: "no-assessable-row", rows, counts, scope };

  // Winner display evidence: one extra deterministic confirmation of exactly
  // the selected layout and recipe, with its seat curves retained.
  const layout = layouts.find((candidate) => candidate.key === selected.layoutKey);
  const recipe = recipesForLayout(layout, run, probeKeys).find((candidate) => candidate.name === selected.recipeName);
  const display = await evaluateLayout({ layout, run, recipes: [recipe], includeCurves: true });
  const winner = display?.rows?.[0] || selected;
  return {
    outcome: verdict === "passing" ? OUTCOME.PASSING : OUTCOME.LIMITED,
    selected: winner,
    selectedLayout: layout,
    limitingSeat: limitingSeat(winner.assessment),
    seatsOutside: seatsOutsideScreen(winner.assessment),
    rows,
    counts,
    scope,
  };
}

function countsOf(layouts, results) {
  const rows = results.flatMap((result) => result?.rows || []);
  return {
    layouts: layouts.length,
    rejected: results.filter((r) => r?.status === "rejected").length,
    incomplete: results.filter((r) => !r || r.status === "incomplete").length,
    rows: rows.length,
    eligibleRows: rows.filter((r) => r.good).length,
    ineligibleRows: rows.filter((r) => !r.good).length,
  };
}