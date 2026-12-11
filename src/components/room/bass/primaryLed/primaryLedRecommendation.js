// primaryLedRecommendation.js
// ---------------------------------------------------------------------------
// The application entry point of the validated Primary-led methodology.
//
// Given the frozen live inputs (primaryLedLiveInputs) and the completed Stage 1
// refinement set, it
//   1. admits the refinements against the ACTUAL inventory (primaryLedAdmission),
//   2. marks the incumbent: the geometry the existing practical ranking picks
//      AFTER cabinet feasibility, using its own provisional qualification logic
//      on the feasible entries (handover section 2, step 5),
//   3. commissions the whole admitted set and selects with the validated
//      selector (primaryLedCommissioning -> primaryLedSelector),
//   4. returns one verdict stamped with the scope searched and an identity that
//      binds it to the exact inputs it was computed from.
//
// The evaluator is injected: the application passes the bounded worker pool,
// tests and the five-room replay pass an in-thread evaluator. Nothing here
// changes the installed design.
// ---------------------------------------------------------------------------

import { admitCandidates } from "./primaryLedAdmission";
import { commissionComparisonSet } from "./primaryLedCommissioning";
import { selectQualifiedCandidate } from "@/components/room/bass/stage1/stage1AcousticQualification";
import { finalistKey } from "@/components/room/bass/stage1/stage1FinalistEvidence";
import { OUTCOME, SEARCH_SCOPE, PRIMARY_LED_METHOD_VERSION } from "./primaryLedConstants";

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().filter((k) => value[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** FNV-1a (32-bit) over a stable serialisation: an identity, not a security hash. */
export function primaryLedIdentity(parts) {
  const text = stable(parts);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${PRIMARY_LED_METHOD_VERSION}:${hash.toString(16).padStart(8, "0")}:${text.length}`;
}

/**
 * Everything the verdict depends on. A change to any of it is a different run.
 * The occupied-seat positions are included because they set every transfer.
 */
export function primaryLedRunIdentity(inputs, stage1Fingerprint, quantity) {
  const { run } = inputs;
  return primaryLedIdentity({
    stage1Fingerprint,
    quantity,
    roomDims: run.roomDims,
    rsp: run.rspPosition,
    seats: (run.seatingPositions || []).map((s) => [s.id, s.x, s.y, s.z, s.priority ?? null]),
    inventory: inputs.inventory,
    obstructions: inputs.obstructions,
    lcr: run.integration.speakerSources,
    crossover: run.integration.crossover,
    alternate: run.integration.alternateCrossover,
    physics: run.integration.physics,
    amplifierPowerPerSubW: run.amplifierPowerPerSubW,
    operating: run.operating,
    savedEffectiveTuning: run.savedEffectiveTuning,
  });
}

/** Ordered admission pool from the retained Stage 1 refinements. */
export function buildAdmissionPool(refinedCandidates) {
  return (Array.isArray(refinedCandidates) ? refinedCandidates : []).map((candidate) => ({
    id: candidate.id,
    familyId: candidate.familyId,
    refined: true,
    incumbent: false,
    sources: candidate.sources.map(({ xNorm, yNorm }) => ({ xNorm, yNorm })),
  }));
}

/**
 * Mark the incumbent on the admitted layouts. Filters the existing practical
 * order to the feasible entries and applies the existing provisional
 * qualification / best-available selection to them. The incumbent's own status
 * or P19 earns it no credit beyond this tie preference.
 */
export function markIncumbent(layouts, refinedCandidates, stage1Fingerprint, quantity) {
  const byId = new Map((refinedCandidates || []).map((candidate) => [candidate.id, candidate]));
  const feasible = layouts.map((layout) => byId.get(layout.id)).filter(Boolean);
  if (!feasible.length) return null;
  const qualified = selectQualifiedCandidate(feasible, (candidate) => finalistKey(candidate, quantity, stage1Fingerprint));
  const chosen = qualified.target || qualified.bestAvailable || feasible[0];
  const layout = layouts.find((candidate) => candidate.id === chosen.id);
  if (layout) layout.incumbent = true;
  return layout || null;
}

/** Compact, transport-safe summary of the comparison rows (no seat curves). */
function summariseRows(rows) {
  return rows.map((row) => ({
    layoutId: row.layoutId,
    recipeName: row.recipeName,
    eligible: Boolean(row.good),
    reason: row.good ? null : (row.ineligibleReason || null),
    outsideCount: row.good ? row.n : null,
    primaryWorstDb: row.good ? row.P[0] : null,
    secondaryWorstDb: row.good ? row.S[0] : null,
  }));
}

/**
 * @param {object} p
 * @param {object} p.inputs               primaryLedLiveInputs result `.inputs`
 * @param {Array}  p.refinedCandidates    Stage 1 `refinedCandidates` for the quantity
 * @param {string} p.stage1Fingerprint    Stage 1 fingerprint the candidates belong to
 * @param {Function} p.evaluateLayout     async ({layout, run, recipes, includeCurves})
 * @returns {Promise<object>} the commissioned recommendation
 */
export async function runPrimaryLedRecommendation({
  inputs, refinedCandidates, stage1Fingerprint, evaluateLayout,
  concurrency = 1, isCancelled = () => false, onProgress = null,
}) {
  const quantity = inputs.quantity;
  const identity = primaryLedRunIdentity(inputs, stage1Fingerprint, quantity);
  const base = { method: PRIMARY_LED_METHOD_VERSION, identity, quantity, stage1Fingerprint, scope: SEARCH_SCOPE.SHORTLIST };

  const admission = admitCandidates(buildAdmissionPool(refinedCandidates), {
    inventory: inputs.inventory, roomDims: inputs.roomDims, obstructions: inputs.obstructions,
  });
  if (!admission.layouts.length) {
    return { ...base, outcome: OUTCOME.UNAVAILABLE, reason: "no-physically-feasible-layout", admitted: 0, rejected: admission.rejected, rows: [] };
  }
  markIncumbent(admission.layouts, refinedCandidates, stage1Fingerprint, quantity);

  const result = await commissionComparisonSet({
    layouts: admission.layouts, run: inputs.run, evaluateLayout, concurrency, isCancelled, onProgress, scope: SEARCH_SCOPE.SHORTLIST,
  });
  return {
    ...base,
    outcome: result.outcome,
    reason: result.reason || null,
    admitted: admission.layouts.length,
    rejected: admission.rejected,
    counts: result.counts,
    rows: summariseRows(result.rows || []),
    selected: result.selected ? {
      layoutId: result.selected.layoutId,
      recipeName: result.selected.recipeName,
      incumbent: result.selected.incumbent === true,
      arrangement: result.selectedLayout.sources.map((s) => ({ sourceId: s.sourceId, xNorm: s.xNorm, yNorm: s.yNorm })),
      cabinetCentres: result.selected.cabinetCentres,
      sourceIds: result.selected.sourceIds,
      appliedTuning: result.selected.appliedTuning,
      crossover: result.selected.crossover,
      formal: result.selected.formal,
      assessment: result.selected.assessment,
    } : null,
    limitingSeat: result.limitingSeat || null,
    seatsOutside: result.seatsOutside || [],
  };
}