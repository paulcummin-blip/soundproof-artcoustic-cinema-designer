// adiDesignerSummary.js
// ---------------------------------------------------------------------------
// The Bass Optimisation card's DESIGNER view model.
//
// Product rule: the default card is a design decision, not a diagnostic panel.
// This module reduces the saved Optimisation Plan, the run evidence and the
// canonical presentation state to exactly five designer-facing facts:
//
//   1. what was tested        (design options + acoustic calculations)
//   2. what was found         (per-lever outcomes, fixed least-intrusive order)
//   3. what is recommended    (plain English, no candidate ids, no coordinates)
//   4. can it be applied      (only when the canonical state says it is safe)
//   5. can it be undone
//
// It performs no calculation and invents no number: every value is read from an
// existing authority (plan metrics, whole-number dB formatting, estimate
// authority) or omitted. Technical material — ids, coordinates, fingerprints,
// proxy counts, rejection reasons — is never returned for the default view; the
// Engineer Details disclosure reads the raw plan and evidence directly.
// ---------------------------------------------------------------------------

import {
  OPTIMISER_EVIDENCE_STATUS_LABEL,
  OPTIMISER_LEVER,
  OPTIMISER_PLAN_STATUS,
} from "./optimiserPlanConstants.js";
import { leverLabel, OPTIMISER_FAMILY_SEQUENCE } from "./optimiserLeverOrder.js";
import {
  OPTIMISER_LEVER_VERDICT,
  describeLeverEffect,
  resolveLeverVerdict,
  resolveLimitingMetric,
} from "./optimiserLeverVerdict.js";
import {
  deltaText,
  deviationText,
  frequencyText,
  levelText,
  wholeDbImprovement,
} from "./optimiserWholeNumberDb.js";
import { leverIsOfferable } from "./optimiserPlanSave.js";
import { estimateOptimiserCalculations, resultSentence } from "./optimiserCalculationEstimate.js";
import {
  ADI_ROW_OUTCOME,
  ADI_ROW_STATUS,
  buildFamilyLedgerRows,
  familySearchEvaluated,
} from "./optimiserFamilyLedgerRows.js";
import { PLACEMENT_THEORETICAL_NOTE, describePlacementMove } from "./placementMoveAuthority.js";
import {
  PLACEMENT_CREDIBILITY,
  subwooferGroupCounts,
} from "./placementPlausibilityAuthority.js";
import {
  resolvePlacementGate,
  resolvePlacementRecommendation,
} from "./placementRecommendationAuthority.js";
import { LEVER_APPLY_LABEL, LEVER_UNDO_LABEL } from "./optimiserPlanLeverApply.js";
import { buildLiveFamilyRows } from "./optimiserLiveProgress.js";
import { ADI_BASS_OPTIMISER_LABEL } from "./resolveAdiOptimiserJourney.js";
import {
  alternativeIsWorseThanCurrent,
  RECOMMENDATION_NOT_CURRENT_SENTENCE,
} from "./recommendationCurrency.js";
import { OPTIMISER_PRESENTATION_STATE } from "./resolveOptimiserPresentationState.js";
import { resolveOptimiserCurrentP20 } from "./optimiserCurrentP20.js";
import {
  OPTIMISER_APPLIED_STATE,
  OPTIMISER_DECISION_TYPE,
  buildOptimiserResultViewModel,
} from "./optimiserResultViewModel.js";
import { parityBlocksApply } from "./optimiserBaselineAuthority.js";
import { buildFutureCapabilityNotes, liveFamilyKeys } from "./optimiserLiveFamilies.js";
import {
  CALIBRATION_CLAIM_LEVERS,
  CALIBRATION_EVIDENCE_MISSING_MESSAGE,
  CALIBRATION_EVIDENCE_RESULT,
  CALIBRATION_EVIDENCE_STATUS,
  calibrationEvidenceFor,
  describeCalibrationLever,
  resolveCalibrationEvidenceState,
} from "./optimiserCalibrationEvidence.js";

export const ADI_TESTED_TITLE = "What ADI tested";
// LEVEL 2 of the card's information hierarchy: the concise professional summary
// a cinema designer or calibrator reads. Developer diagnostics live one level
// further down, behind the internal debug gate.
export const ADI_ENGINEER_DETAILS_TITLE = "Technical details";
export const ADI_ACTION_NONE = "—";

export const ADI_STALE_COPY = Object.freeze({
  MESSAGE: "An earlier evaluation found a possible improvement. ADI assesses the current design automatically before any change is applied.",
  INSTRUCTION: "The design has changed since that evaluation.",
  PREVIOUS_LABEL: "Previous best result:",
});

// The designer-facing ledger vocabulary — status words and outcome phrases —
// lives with the evidence it describes (optimiserFamilyLedgerRows.js) and is
// re-exported here for the card.
export { ADI_ROW_OUTCOME, ADI_ROW_STATUS };

const LABEL_OVERRIDE = Object.freeze({
  "Subwoofer option": "Sub option",
  "Sub model": "Sub option",
  "Subwoofer model": "Sub option",
});

/**
 * The levers ADI reports on, always in the fixed least-intrusive order: delay,
 * gain, polarity, placement, layout, seating. Low-frequency absorption advice is
 * appended as the final step afterwards.
 *
 * Every one of them is a row. A capability the optimiser cannot evaluate is not
 * listed at all; the subwoofer model / quantity decision is stated in Engineer
 * details instead.
 */
const leverOrder = () => (
  Array.isArray(OPTIMISER_FAMILY_SEQUENCE) && OPTIMISER_FAMILY_SEQUENCE.length
    ? liveFamilyKeys(OPTIMISER_FAMILY_SEQUENCE)
    : []
);

function leverKeyOf(row) {
  return row?.lever ?? row?.leverKey ?? row?.key ?? null;
}

function findLeverRow(planView, key) {
  const rows = Array.isArray(planView?.levers) ? planView.levers : [];
  return rows.find((row) => leverKeyOf(row) === key) || null;
}

function displayLabel(key) {
  const base = (() => {
    try {
      return leverLabel(key) || key;
    } catch {
      return key;
    }
  })();
  return LABEL_OVERRIDE[base] || base;
}

/** One short sentence at most — the card never shows a paragraph. */
function shortPhrase(text, maxLength = 78) {
  if (typeof text !== "string" || !text.trim()) return null;
  const first = text.trim().split(/(?<=\.)\s/)[0].trim();
  return first.length <= maxLength ? first : `${first.slice(0, maxLength - 1).trimEnd()}…`;
}

function wholeNumberDeviation(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return deviationText(number);
}

/** "L1" — the published level, or the value as stated when it is already one. */
function levelPhrase(value) {
  if (value == null) return null;
  const number = Number(value);
  if (Number.isFinite(number)) return levelText(number);
  const text = String(value).trim();
  return text ? text : null;
}

/** The P20 headline: level and whole-number deviation, or whichever exists. */
function p20Line(level, deviation) {
  const levelPart = levelPhrase(level);
  const deviationPart = wholeNumberDeviation(deviation);
  if (levelPart && deviationPart) return `P20: ${levelPart} · ${deviationPart}`;
  if (deviationPart) return `P20: ${deviationPart}`;
  if (levelPart) return `P20: ${levelPart}`;
  return null;
}

/**
 * The recommended lever: the ONE lever that carries an independently evaluated
 * change which clears the materiality gate and whose destination geometry is
 * legal. A lever that was evaluated but is below the gate is never presented as
 * a recommendation — it is reported as tested with no useful improvement.
 */
function resolveRecommendedLever(planView, { suppressedLeverKeys = [] } = {}) {
  const rows = Array.isArray(planView?.levers) ? planView.levers : [];
  const baseline = planView?.baseline || null;
  // A lever the professional plausibility gate refuses is not a recommendation,
  // however mathematical its improvement: it can never become the one change the
  // card offers to apply.
  const offerable = rows.filter((row) => leverIsOfferable(row, baseline)
    && !suppressedLeverKeys.includes(leverKeyOf(row)));
  if (offerable.length !== 1) return null;
  return leverKeyOf(offerable[0]);
}

/**
 * The seating recommendation's own evaluated detail, in whole numbers. Every
 * value is read from the lever's persisted effect and the plan's baseline —
 * nothing here is recalculated. Null for every other recommendation.
 */
/**
 * The seating lever's own evaluated result: "P20: ±13 dB (14 dB improvement)".
 * The movement it evaluated is the card's recommendation headline, so this
 * states the performance the move produced — the final deviation first, with
 * the size of the improvement beside it, in whole dB. When nothing improved,
 * the final value is stated on its own and no gain is claimed.
 */
function seatingResultPhrase(row, baseline = null) {
  const deviation = deviationText(row?.effect?.p20VariationDb);
  if (!deviation) return null;
  const improvement = wholeDbImprovement(baseline?.p20VariationDb, row?.effect?.p20VariationDb);
  return improvement != null
    ? `P20: ${deviation} (${improvement} dB improvement)`
    : `P20: ${deviation}`;
}

function seatingRecommendationDetail({ row, baseline = null, currentP20 = null } = {}) {
  if (!row?.seating?.movementLabel) return null;
  const effect = row.effect || null;
  return {
    movementLabel: row.seating.movementLabel,
    wholeBlockMoved: row.seating.wholeBlockMoved === true,
    reason: shortPhrase(row.reason, 160),
    // The before value is the CURRENT design's own result. When the evaluation
    // ran against a different current state, no current before/after pair is
    // stated: the run's own figures are explained in baselineNote instead.
    p20Before: currentP20?.runBaselineDiffers ? null : deviationText(baseline?.p20VariationDb),
    p20After: deviationText(effect?.p20VariationDb),
    // Taken from the two published whole values themselves, so the stated
    // improvement always adds up with the before → after figures beside it.
    p20ImprovementDb: wholeDbImprovement(baseline?.p20VariationDb, effect?.p20VariationDb),
    baselineNote: currentP20?.runBaselineDiffers
      ? `Measured in that evaluation, which compared against a different current result (P20 ${currentP20.runBaselineDeviation}). Current design: P20 ${currentP20.deviationText}.`
      : null,
    p20LevelBefore: levelText(effect?.p20LevelBefore ?? baseline?.p20Level),
    p20LevelAfter: levelText(effect?.p20LevelAfter),
    p19Delta: deltaText(effect?.p19DeltaDb),
    p14Delta: deltaText(effect?.p14DeltaDb),
    p18DeltaHz: Number.isFinite(Number(effect?.p18DeltaHz)) ? Number(effect.p18DeltaHz) : null,
    outputDelta: deltaText(effect?.outputDeltaDb),
    worstSeat: effect?.worstSeatId
      ? `${effect.worstSeatId}${frequencyText(effect.worstFrequencyHz) ? ` · ${frequencyText(effect.worstFrequencyHz)}` : ""}`
      : null,
    tradeOff: row.tradeOff?.reason || null,
    destinationsValid: row.validation?.destinationsValid ?? null,
    validationBasis: row.validation?.basis || null,
    validationReason: row.validation?.reason || null,
  };
}

/**
 * The "What ADI tested" rows, in the fixed order. Every lever is always present:
 * an evaluated lever states its own outcome, and one the model cannot evaluate
 * states that with its reason. Nothing reads as an evaluated lever unless the
 * run's own evidence says it was evaluated.
 *
 * While a run is in progress the rows come from the engine's own live progress
 * (`liveRows`): every lever is Waiting, Testing, Tested, or clearly marked as a
 * capability the model does not have. Nothing is read from the previous run's
 * evidence during a run, so the card can never look idle while ADI is working.
 *
 * Once a pass has COMPLETED (`runComplete`), no supported lever may read as
 * "Not yet run": each one reports its own outcome — Tested, Recommended,
 * Rejected or Trade-off. The result panel and this table therefore agree: an
 * area the optimiser evaluated is never stated as one it has not reached.
 */
export function buildTestedOptionRows(
  planView,
  {
    recommendedLever = null,
    appliedLever = null,
    liveRows = null,
    roomDims = null,
    layoutCounts = null,
    placementPlausibility = null,
    runComplete = false,
  } = {},
) {
  if (Array.isArray(liveRows) && liveRows.length) return liveRows;
  const lastKey = leverOrder()[leverOrder().length - 1] || null;
  // The run's resolved per-category search status — the SAME authority the
  // Searches-performed list reads. A family the run did not genuinely evaluate
  // (zero probes, gate closed, zero confirmed candidates) is never shown as
  // "Tested" here, so the tested table and the search-status list never
  // contradict each other for the same run.
  const searchStatus = planView?.searchStatus || null;
  // The run's own per-family evidence: what each family actually did. Null for a
  // saved record that carries no family ledger (an older plan), in which case
  // the plan's own lever rows are the only evidence there is.
  const familyRows = buildFamilyLedgerRows({
    families: planView?.run?.families,
    baseline: planView?.baseline || null,
    runComplete,
    searchStatus,
    // The calibration levers' own retained evidence: a calibration row may state
    // "no useful improvement found" only when this proves the search ran.
    calibrationEvidence: planView?.calibrationEvidence || null,
  });
  return leverOrder().map((key) => {
    const row = findLeverRow(planView, key);
    const label = displayLabel(key);
    const isLast = key === lastKey;
    // The professional plausibility gate applies to the placement lever only.
    const plausibility = key === OPTIMISER_LEVER.PLACEMENT ? placementPlausibility : null;
    const evaluated = row?.evaluated === true;
    const hasChanges = Array.isArray(row?.changes) && row.changes.length > 0;

    if (key === appliedLever) {
      return { key, label, status: ADI_ROW_STATUS.APPLIED, outcome: "Undo to review the previous design", action: null };
    }

    if (key === recommendedLever && evaluated && hasChanges) {
      // A physical recommendation states the movement itself — "move the front
      // subs wider along the front wall", "move the seating 100 mm toward the
      // screen" — beside its evaluated effect, in whole dB.
      const movement = row?.seating?.movementLabel
        || row?.movementLabel
        || describePlacementMove({ changes: row?.changes, roomDims, layoutCounts })?.movementLabel
        || null;
      const effect = shortPhrase(describeLeverEffect(row?.effect));
      return {
        key,
        label,
        status: ADI_ROW_STATUS.RECOMMENDED,
        // The seating lever's movement is the card's own recommendation
        // headline, so this row states the result that move produced.
        outcome: row?.seating
          ? (seatingResultPhrase(row, planView?.baseline || null) || movement || effect || null)
          : (movement ? (effect ? `${movement} ${effect}` : movement) : (effect || null)),
        action: "apply",
      };
    }

    // ── The saved run evidence ──
    // A family the run evaluated is never shown as "Not evaluated": its status
    // and outcome are read from the per-family ledger the run saved. Used only
    // where the plan carries no lever evaluation of its own, so plan evidence
    // always wins.
    const familyRow = familyRows ? familyRows[key] : null;
    if (!evaluated && familyRow) {
      return {
        key,
        label,
        status: familyRow.status,
        outcome: familyRow.outcome,
        action: null,
        // A row that cannot be applied says what to do about it ("Re-run to
        // apply") rather than leaving the action column unexplained.
        actionText: familyRow.actionText || null,
      };
    }

    // ── Not evaluated by this plan ──
    // Stated in the fixed vocabulary. A family the model cannot evaluate says
    // so; a family this evaluation did not search says that, and never the
    // vague "Not tested", "Not evaluated" or "Not available".
    if (!evaluated) {
      // ── Calibration levers ── the panel's calibration finding names delay,
      // gain and polarity. Their rows may state "no useful improvement found"
      // ONLY when the saved record proves the run tested them and kept the best
      // candidate that came of it; otherwise the row says the evidence was not
      // retained and asks for the re-run. This is the same rule the per-family
      // ledger applies, so a saved record that kept no family ledger cannot make
      // the claim either.
      if (CALIBRATION_CLAIM_LEVERS.includes(key)) {
        const leverEvidence = calibrationEvidenceFor(planView?.calibrationEvidence, key);
        if (leverEvidence?.evidenceStatus !== CALIBRATION_EVIDENCE_STATUS.RETAINED) {
          return {
            key,
            label,
            status: ADI_ROW_STATUS.NOT_RUN,
            outcome: CALIBRATION_EVIDENCE_MISSING_MESSAGE,
            action: null,
          };
        }
        // The calibration evidence and the run's resolved search status must
        // agree. When the searchStatus says this category was not genuinely
        // evaluated (zero confirmed candidates), the retained evidence does not
        // override it — the row states the evidence was not retained and asks
        // for the re-run, so the tested table never contradicts the
        // Searches-performed list.
        if (familySearchEvaluated(searchStatus, key) === false) {
          return {
            key,
            label,
            status: ADI_ROW_STATUS.NOT_RUN,
            outcome: CALIBRATION_EVIDENCE_MISSING_MESSAGE,
            action: null,
          };
        }
        return {
          key,
          label,
          status: leverEvidence.result === CALIBRATION_EVIDENCE_RESULT.TRADE_OFF
            ? ADI_ROW_STATUS.TRADE_OFF
            : ADI_ROW_STATUS.TESTED,
          outcome: describeCalibrationLever(leverEvidence) || ADI_ROW_OUTCOME.NO_USEFUL,
          action: null,
        };
      }
      // A different subwoofer model or quantity is a design decision, not a
      // search — it is never silently omitted, and it never claims the lever was
      // tested.
      if (/sub/i.test(key)) {
        return {
          key,
          label,
          status: ADI_ROW_STATUS.NOT_YET_SUPPORTED,
          outcome: ADI_ROW_OUTCOME.COMPARE_SEPARATELY,
          action: null,
        };
      }
      // An alternative layout is checked through the placement search. When that
      // search ran, layout reports its outcome; when it did not, layout says so
      // without ever claiming the capability is missing.
      if (/layout/i.test(key)) {
        const placement = findLeverRow(planView, "placement");
        // Layout is searched inside the placement pool, so it follows the run's
        // resolved placement search status. When the run did not genuinely
        // evaluate placement (gate closed, no terminal status), layout is not
        // stated as searched either — the tested table and the Searches-performed
        // list read the same authority.
        const placementGenuinelyEvaluated =
          familySearchEvaluated(searchStatus, "placement") !== false;
        // A completed pass searched the alternative layouts inside the placement
        // pool, so its outcome is stated either way.
        const layoutSearched = placementGenuinelyEvaluated && (
          runComplete
          || placement?.evaluated === true
          || buildFamilyLedgerRows({
            families: planView?.run?.families,
            runComplete,
            searchStatus,
            calibrationEvidence: planView?.calibrationEvidence || null,
          })
            ?.["placement"]?.status === ADI_ROW_STATUS.TESTED
        );
        return {
          key,
          label,
          status: layoutSearched ? ADI_ROW_STATUS.TESTED : ADI_ROW_STATUS.NOT_RUN,
          outcome: layoutSearched ? ADI_ROW_OUTCOME.NO_BETTER_LAYOUT : ADI_ROW_OUTCOME.NOT_SEARCHED_IN_RUN,
          action: null,
        };
      }
      // Seating is the last resort: it is searched only once the practical
      // options are exhausted. The run's resolved searchStatus is the authority
      // for whether a seating evaluation genuinely ran. When it did, the row is
      // Tested; when it did not, the last-resort policy state — never "Tested".
      if (isLast) {
        if (familySearchEvaluated(searchStatus, key) === true) {
          return {
            key,
            label,
            status: ADI_ROW_STATUS.TESTED,
            outcome: ADI_ROW_OUTCOME.NO_USEFUL,
            action: null,
          };
        }
        return {
          key,
          label,
          status: ADI_ROW_STATUS.LAST_RESORT,
          outcome: ADI_ROW_OUTCOME.SEATING_LAST_RESORT,
          action: null,
        };
      }
      // A completed pass covered the calibration levers (delay, gain, polarity):
      // the row states the outcome of that pass — Tested with no useful
      // improvement — never "Not yet run". This is the one rule that keeps the
      // result panel and this table in agreement after a run. It is gated by the
      // run's resolved search status: a lever the run did not genuinely evaluate
      // (zero confirmed candidates, no canonical evaluation) is never shown as
      // "Tested" merely because the pass completed.
      if (runComplete && familySearchEvaluated(searchStatus, key) !== false) {
        return {
          key,
          label,
          status: ADI_ROW_STATUS.TESTED,
          outcome: ADI_ROW_OUTCOME.NO_USEFUL,
          action: null,
        };
      }
      const reason = shortPhrase(row?.notEvaluatedReason)
        || OPTIMISER_EVIDENCE_STATUS_LABEL?.[row?.evidenceStatus]
        || null;
      return {
        key,
        label,
        status: ADI_ROW_STATUS.NOT_RUN,
        outcome: reason && !/baseline/i.test(reason) ? reason : ADI_ROW_OUTCOME.NOT_SEARCHED_IN_RUN,
        action: null,
      };
    }

    // Evaluated but not the change the card applies: the lever's OWN verdict
    // word, so a rejected or trade-off change is never shown as a plain "Tested"
    // row with only a number beside it.
    const leverVerdict = resolveLeverVerdict({
      effect: row?.effect || null,
      baseline: planView?.baseline || null,
      tested: true,
    });
    const phrase = row?.seating?.movementLabel
      || shortPhrase(describeLeverEffect(row?.effect))
      || shortPhrase(row?.reason)
      || null;

    if (leverVerdict.verdict === OPTIMISER_LEVER_VERDICT.REJECTED) {
      return { key, label, status: ADI_ROW_STATUS.REJECTED, outcome: leverVerdict.summary, action: null };
    }
    if (leverVerdict.verdict === OPTIMISER_LEVER_VERDICT.TRADE_OFF) {
      return { key, label, status: ADI_ROW_STATUS.TRADE_OFF, outcome: leverVerdict.summary, action: null };
    }
    if (leverVerdict.verdict === OPTIMISER_LEVER_VERDICT.RECOMMENDED) {
      // A genuine improvement that is not the one change the card applies.
      // A movement outside the practical placement envelope is stated as
      // theoretical: the improvement is real, the move is not offered by default.
      if (row?.practical === false) {
        return {
          key,
          label,
          status: ADI_ROW_STATUS.TESTED,
          outcome: row?.theoreticalReason
            ? `${PLACEMENT_THEORETICAL_NOTE} ${row.theoreticalReason}`
            : PLACEMENT_THEORETICAL_NOTE,
          action: null,
        };
      }
      // The professional plausibility gate outranks the mathematical verdict. A
      // change it refuses is stated as a non-actionable note — never as a
      // recommendation, and never with an Apply.
      if (plausibility?.credibility === PLACEMENT_CREDIBILITY.SUPPRESSED) {
        return {
          key,
          label,
          status: ADI_ROW_STATUS.TESTED,
          outcome: plausibility.suitabilityNote || ADI_ROW_OUTCOME.NO_USEFUL,
          action: null,
        };
      }
      if (plausibility?.credibility === PLACEMENT_CREDIBILITY.REVIEW) {
        return {
          key,
          label,
          status: plausibility.status || ADI_ROW_STATUS.TESTED,
          outcome: plausibility.suitabilityNote || ADI_ROW_OUTCOME.NO_USEFUL,
          action: null,
        };
      }
      if (row?.validation?.destinationsValid === false) {
        return {
          key,
          label,
          status: ADI_ROW_STATUS.REJECTED,
          outcome: `Rejected — the destination positions could not be confirmed as safe${
            row?.validation?.reason ? `: ${shortPhrase(row.validation.reason, 60)}` : ""
          }`,
          action: null,
        };
      }
      const offerableCount = (Array.isArray(planView?.levers) ? planView.levers : [])
        .filter((candidate) => leverIsOfferable(candidate, planView?.baseline || null)).length;
      return {
        key,
        label,
        status: ADI_ROW_STATUS.RECOMMENDED,
        outcome: phrase || leverVerdict.summary,
        action: null,
        actionText: offerableCount > 1 ? "Apply one at a time" : null,
      };
    }
    if (leverVerdict.verdict === OPTIMISER_LEVER_VERDICT.NOT_APPLICABLE) {
      return {
        key,
        label,
        status: ADI_ROW_STATUS.TESTED,
        outcome: shortPhrase(row?.reason) || leverVerdict.summary,
        action: null,
      };
    }

    // Evaluated, inside the action threshold: the fixed "no useful improvement"
    // outcome states the threshold itself rather than leaving a bare number.
    return {
      key,
      label,
      status: ADI_ROW_STATUS.TESTED,
      outcome: (row?.seating ? seatingResultPhrase(row, planView?.baseline || null) : null)
        || row?.seating?.movementLabel
        || leverVerdict.summary
        || phrase
        || ADI_ROW_OUTCOME.NO_USEFUL,
      action: null,
    };
  });
}

/**
 * Apply safety. An Apply action exists only when ALL of these hold:
 * the canonical presentation state says the plan is applicable; the plan is
 * current (never stale); individual lever effects were evaluated (a
 * combined-only effect is never independently applicable); a single lever is
 * recommended with evaluated changes; and, when P20 is the limiting metric, the
 * improvement is at least 1 dB.
 */
export function resolveApplyPermission({ planView, presentation, recommendedLever, currentP20 = null, parityBlocked = false }) {
  if (!recommendedLever) {
    return { allowed: false, reason: "No single evaluated change is available to apply." };
  }
  // Parity first: the baseline must be the published bass result. Nothing from a
  // result whose parity was never established can be applied.
  if (parityBlocked === true) {
    return {
      allowed: false,
      reason: planView?.baselineParity?.message
        || "This optimiser baseline does not match the published bass result. ADI refreshes the bass assessment automatically; use Retry Assessment if it does not complete.",
    };
  }
  // The candidate was measured from a different current state than the design
  // measures now — that improvement is evidence, never an offer to apply.
  if (currentP20?.runBaselineDiffers) {
    return {
      allowed: false,
      reason: "This evaluation was measured against a different current result. ADI assesses the current design automatically before any change can be applied.",
    };
  }
  if (presentation?.showApply !== true) {
    return { allowed: false, reason: "There is nothing safe to apply in the current optimisation state." };
  }
  if (planView?.status !== "current" && planView?.status !== undefined && String(planView?.status) !== "current") {
    return { allowed: false, reason: "This optimisation result belongs to an earlier design state. ADI assesses the current design automatically before any change can be applied." };
  }
  if (planView?.individualEffectsEvaluated !== true) {
    return { allowed: false, reason: "No lever was evaluated on its own, so no change can be applied independently." };
  }

  const row = findLeverRow(planView, recommendedLever);
  if (!row || row.evaluated !== true || !Array.isArray(row.changes) || row.changes.length === 0) {
    return { allowed: false, reason: "The change behind this result was not kept, so it cannot be applied." };
  }
  // A theoretical placement is evidence, never an offer.
  if (row.practical === false) {
    return {
      allowed: false,
      reason: `${PLACEMENT_THEORETICAL_NOTE}${row.theoreticalReason ? ` ${row.theoreticalReason}` : ""}`,
    };
  }

  const limiting = String(resolveLimitingMetric(planView?.baseline) || "");
  if (limiting.includes("20")) {
    const improvement = Number(row?.effect?.p20DeltaDb ?? NaN);
    if (Number.isFinite(improvement)) {
      // A negative delta is a REGRESSION: it is never applied, and it is never
      // described as an improvement of any size.
      if (improvement < 0) {
        return { allowed: false, reason: RECOMMENDATION_NOT_CURRENT_SENTENCE };
      }
      if (improvement < 1) {
        return { allowed: false, reason: "The improvement is below the 1 dB action threshold, so no change is applied." };
      }
    }
  }

  return {
    allowed: true,
    lever: recommendedLever,
    label: LEVER_APPLY_LABEL[recommendedLever] || `Apply ${displayLabel(recommendedLever).toLowerCase()}`,
  };
}

/** Can this result be undone? Only a result that was applied to the design. */
export function resolveUndoPermission({ planView, appliedLever = null }) {
  if (appliedLever) {
    return {
      allowed: true,
      lever: appliedLever,
      label: LEVER_UNDO_LABEL[appliedLever] || "Undo change",
    };
  }
  if (Number(planView?.appliedCount) > 0) return { allowed: true, lever: null, label: "Undo change" };
  return { allowed: false, lever: null, label: null };
}

/**
 * Which families were evaluated, for the absorption advice's own checks. The
 * plan's lever rows are preferred; a run that saved terminal evidence has none,
 * so its family ledger is used instead. It states what the run did — nothing is
 * inferred from a family the run never searched.
 */
function absorptionLeverRows(planView) {
  const levers = Array.isArray(planView?.levers) ? planView.levers : [];
  if (levers.length > 0) return levers;
  const families = Array.isArray(planView?.run?.families) ? planView.run.families : [];
  return families.map((entry) => ({ lever: entry?.family || null, evaluated: entry?.tested === true }));
}

/**
 * The complete designer view model for the card.
 * `currentP20Deviation` comes from the published authority; everything else is
 * read from the saved plan. Missing authorities produce null — never a guess.
 */
export function buildAdiDesignerSummary({
  planView = null,
  presentation = null,
  liveProgress = null,
  instances = [],
  seatCount = null,
  currentP20Deviation = null,
  currentP20Level = null,
  limitingFrequencyHz = null,
  appliedLever = null,
  appliedDirection = null,
  roomDims = null,
  // The canonical published Bass result, the run's identity and the resolved
  // trade-off state. With these the card's ONE result view model is built here,
  // so every surface below reads the same decision, the same winner, the same
  // current/proposed pair and the same limiting frequency.
  completedBassAuthority = null,
  identity = null,
  tradeOffState = null,
} = {}) {
  const state = presentation?.state || null;
  const stale = state === OPTIMISER_PRESENTATION_STATE.STALE;
  const noRun = state === OPTIMISER_PRESENTATION_STATE.NO_RUN;
  // While ADI is working, the rows are its live progress through the fixed
  // sequence — never the previous run's evidence.
  const running = state === OPTIMISER_PRESENTATION_STATE.RUNNING || liveProgress?.running === true;

  // ── Has a pass finished for this design? ──
  // After a completed pass no supported lever may read as "Not yet run": each one
  // reports its own outcome. Read from the saved plan and the one presentation
  // authority — never inferred from another lever's result, and never true while
  // a run is still working.
  const planStatus = planView?.status || null;
  const planSaved = planStatus === OPTIMISER_PLAN_STATUS.CURRENT
    || planStatus === OPTIMISER_PLAN_STATUS.STALE
    || Boolean(planView?.run?.completedAt);
  const runComplete = !running && (planSaved
    || state === OPTIMISER_PRESENTATION_STATE.PLAN_AVAILABLE
    || state === OPTIMISER_PRESENTATION_STATE.NO_USEFUL_IMPROVEMENT
    || state === OPTIMISER_PRESENTATION_STATE.STALE);

  // The estimate authority states the design options ADI evaluates and the
  // acoustic work underneath them. The sentence is produced by that authority,
  // never assembled here, so the two counts can never disagree.
  const estimate = estimateOptimiserCalculations({ instances, roomDims });
  const designOptions = estimate?.available === true ? Number(estimate.total) : NaN;
  const testedSentence = Number.isFinite(designOptions) && designOptions > 0
    ? resultSentence(designOptions, { seatCount, activeSubwooferCount: estimate.sourceCount })
    : null;

  // ONE current-P20 authority for the whole card: the published current result
  // first — the same value the tooltip, seat pill, graph marker and result strip
  // show — with the run's baseline only as a fallback when no published value
  // exists. When the run's own baseline differs, every absolute before/after
  // value on the card is that run's evidence and is labelled as such.
  const currentP20 = resolveOptimiserCurrentP20({
    authorityP20: {
      variationDb: currentP20Deviation,
      level: currentP20Level,
      worstFrequencyHz: limitingFrequencyHz,
    },
    planView,
  });

  // The saved parity record: no lever from a result whose baseline parity was
  // never established against the published result may be applied.
  const parityBlocked = parityBlocksApply(planView?.baselineParity);

  // ── The final professional plausibility gate ──
  // Read once, against the layout the designer actually has, so the recommended
  // lever, the "What ADI tested" rows and the placement panel all pass through
  // one gate and can never disagree about the same evaluated change.
  const layoutCounts = subwooferGroupCounts(instances, roomDims);
  const placementPlausibility = resolvePlacementGate({ planView, roomDims, layoutCounts })?.verdict || null;
  const placementSuppressed = placementPlausibility?.credibility === PLACEMENT_CREDIBILITY.SUPPRESSED;

  const recommendedLever = resolveRecommendedLever(planView, {
    suppressedLeverKeys: placementSuppressed ? [OPTIMISER_LEVER.PLACEMENT] : [],
  });
  // ── The current design is the reference ──
  // The evaluated row behind the recommendation is read ONCE, so the permission,
  // the panel's headline and the placement panel all judge the SAME evaluation
  // against the SAME current result. An evaluation that no longer improves the
  // design as it stands keeps its evidence and loses its offer.
  const evaluatedRow = recommendedLever ? findLeverRow(planView, recommendedLever) : null;
  const recommendationNotCurrent = evaluatedRow
    ? alternativeIsWorseThanCurrent({
      effectP20VariationDb: evaluatedRow?.effect?.p20VariationDb ?? null,
      currentP20DeviationDb: currentP20Deviation,
      runBaselineDiffers: currentP20?.runBaselineDiffers === true,
    })
    : false;
  const apply = recommendationNotCurrent
    ? { allowed: false, reason: RECOMMENDATION_NOT_CURRENT_SENTENCE }
    : resolveApplyPermission({ planView, presentation, recommendedLever, currentP20, parityBlocked });
  const undo = resolveUndoPermission({ planView, appliedLever });
  const liveRows = running ? buildLiveFamilyRows(liveProgress) : null;
  const leverRows = buildTestedOptionRows(planView, {
    recommendedLever,
    appliedLever,
    liveRows,
    roomDims,
    layoutCounts,
    placementPlausibility,
    runComplete,
  });

  // ── THE ONE RESULT VIEW MODEL ──
  // Resolved here, once, and returned with the summary, so the panel, Technical
  // details, the review dialogs, Other options and the failure/kept-current
  // states all describe this run the same way. It decides nothing new: it reads
  // the persisted terminal decision, the persisted winning candidate and the
  // canonical published Bass result. No surface below may choose a winner, decide
  // applied/held, or select the limiting frequency for itself.
  const placementRecommendation = resolvePlacementRecommendation({
    planView,
    roomDims,
    presentation,
    appliedLever,
    appliedDirection,
    currentP20,
    parityBlocked,
    layoutCounts,
    recommendationNotCurrent,
  });
  const resultViewModel = buildOptimiserResultViewModel({
    planView,
    identity,
    completedBassAuthority,
    presentation,
    placement: placementRecommendation,
    appliedLever,
    tradeOffState,
    currentP20,
  });
  // The limiting frequency has ONE authority: the view model's. Every surface
  // that states it — including the absorption advice below — reads this value,
  // and a value that is not a frequency reads "Not identified", never "0 Hz".
  const limitingFrequency = resultViewModel.limitingFrequency;

  // THE ONE APPLIED STATE decides whether an Apply is offered at all. The
  // persisted terminal decision is authoritative: a HELD result — including a
  // held trade-off — is never offered as an applyable improvement, and a result
  // already in the design is never offered a second time. The reason stated is
  // the run's own recorded sentence. This changes no apply logic: what Apply
  // DOES is untouched, and the trade-off's own deliberate approval is a separate
  // action that does not read this gate.
  const applyOutcome = resultViewModel.appliedState === OPTIMISER_APPLIED_STATE.HELD
    || resultViewModel.appliedState === OPTIMISER_APPLIED_STATE.APPLIED
    ? {
      allowed: false,
      label: apply.label,
      reason: resultViewModel.decisionReason
        || (resultViewModel.appliedState === OPTIMISER_APPLIED_STATE.APPLIED
          ? "This change is already in the design."
          : "This change was held and is not applied."),
    }
    : apply;

  const baselineDeviation = wholeNumberDeviation(planView?.baseline?.p20VariationDb ?? null);
  const baselineLevel = planView?.baseline?.p20Level ?? null;
  const recommendedRow = evaluatedRow;
  const recommendedDeviation = wholeNumberDeviation(recommendedRow?.effect?.p20VariationDb ?? null);
  const recommendedLevel = recommendedRow?.effect?.p20Level ?? null;
  const recommendedP20 = recommendationNotCurrent
    ? null
    : p20Line(recommendedLevel, recommendedRow?.effect?.p20VariationDb);

  // ── Low-frequency absorption ──
  // Ninth in the fixed order, after every practical lever. Advice only: it never
  // carries an Apply action. It is judged on what the design looks like AFTER
  // the recommended practical change, so a recommendation that already reaches
  // L2 does not attract absorption advice. While ADI is still working there is
  // no advice yet: the row stands as Waiting.
  // REMOVED: generic low-frequency treatment advice is no longer produced.
  const absorption = null;
  const rows = leverRows;

  // Levers that were evaluated without becoming the recommendation: the failed
  // electronic and placement attempts, named for Engineer details only.
  const attemptsWithoutGain = leverRows
    .filter((row) => row.status === ADI_ROW_STATUS.TESTED)
    .map((row) => row.label);

  return {
    state,
    stale,
    noRun,
    statusLabel: presentation?.statusLabel || null,
    staleCopy: stale ? ADI_STALE_COPY : null,
    testedSentence,
    currentP20: p20Line(currentP20Level, currentP20Deviation),
    recommendedP20,
    previousBest: stale && recommendedP20
      ? `${ADI_STALE_COPY.PREVIOUS_LABEL} P20: ${baselineDeviation || ADI_ACTION_NONE} → ${recommendedDeviation || ADI_ACTION_NONE}`
      : stale && baselineDeviation
        ? `${ADI_STALE_COPY.PREVIOUS_LABEL} P20: ${baselineDeviation}`
        : null,
    absorption,
    // The calibration levers' own retained evidence, and what the panel may
    // therefore state about calibration. Read, never recalculated.
    calibrationEvidence: planView?.calibrationEvidence || null,
    calibrationEvidenceState: resolveCalibrationEvidenceState(planView?.calibrationEvidence),
    // Capabilities the optimiser does not evaluate, stated once for the
    // collapsed Engineer details. The levers themselves — including phase, whose
    // crossover-region limitation is stated in its own row — are never repeated
    // here.
    futureCapability: buildFutureCapabilityNotes(),
    attemptsWithoutGain,
    // The recommendation the designer acts on. A seating change is stated as
    // the move itself — that IS what the designer has to do — and the numbers it
    // produced sit directly beneath it in the seating result block.
    recommendation: recommendedLever && !recommendationNotCurrent
      ? (recommendedRow?.seating?.movementLabel
        ? `${recommendedRow.seating.movementLabel}${recommendedRow.seating.wholeBlockMoved ? " (whole seating block)" : ""}`
        : shortPhrase(recommendedRow?.reason) || describeLeverEffect(recommendedRow?.effect) || null)
      : null,
    recommendedLever,
    recommendedLeverLabel: recommendedLever ? displayLabel(recommendedLever) : null,
    // The seating recommendation's own evaluated detail: movement, before/after,
    // trade-offs and destination validity. Null for every other recommendation.
    seatingRecommendation: recommendedRow?.seating && !recommendationNotCurrent
      ? seatingRecommendationDetail({ row: recommendedRow, baseline: planView?.baseline || null, currentP20 })
      : null,
    rows,
    // The placement recommendation, resolved once: the physical move in
    // installer words, what it is expected to do, and whether it can be applied
    // or undone. Null when there is nothing to state about placement. Whether a
    // placement may be PRESENTED as a recommendation at all is decided by the
    // view model's physicalRecommendation below.
    placementRecommendation,
    // ── THE ONE RESULT VIEW MODEL ──
    // Everything a surface needs to describe this run: the one decision, the one
    // winner, the one applied/held state, the labelled current and proposed
    // sides, the affected seat and its recorded regression, the one limiting
    // frequency, and the one physical recommendation.
    resultViewModel,
    decisionType: resultViewModel.decisionType,
    appliedState: resultViewModel.appliedState,
    appliedStateLabel: resultViewModel.appliedStateLabel,
    limitingFrequency,
    actions: {
      canApply: applyOutcome.allowed,
      applyLabel: applyOutcome.label || apply.label,
      applyReason: applyOutcome.allowed ? null : applyOutcome.reason,
      canUndo: undo.allowed,
      undoLabel: undo.label,
      undoLever: undo.lever,
      canRerun: true,
      // No on-plan preview of a proposed change exists yet — the card never
      // implies that one does.
      canPreview: false,
      // ONE wording for every state that offers it.
      rerunLabel: ADI_BASS_OPTIMISER_LABEL,
    },
  };
}