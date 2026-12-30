// resolveOptimiserPlanStatus.js
// ---------------------------------------------------------------------------
// Resolves the SAVED Optimisation Plan against the CURRENT design.
//
// This is a pure read. It never re-runs the optimiser, never recalculates, and
// never rewrites the plan:
//
//   - fingerprint matches        → CURRENT  (rule 2)
//   - design changed / missing   → STALE    (rules 3, 9 — the plan is kept)
//   - per-lever state is derived from the design itself, so Applied is only
//     reported when the saved recommendation still matches what is open now
//     (rule 8).
// ---------------------------------------------------------------------------

import {
  INDIVIDUAL_EFFECT_NOT_EVALUATED,
  NO_EVALUATED_OPTIMISER_CHANGES,
  OPTIMISER_EVIDENCE_STATUS_LABEL,
  OPTIMISER_EVIDENCE_UNAVAILABLE,
  OPTIMISER_LEVER,
  OPTIMISER_LEVER_LABEL,
  OPTIMISER_LEVER_ORDER,
  OPTIMISER_LEVER_STATE,
  OPTIMISER_LEVER_STATE_LABEL,
  OPTIMISER_PLAN_STATUS,
  OPTIMISER_PLAN_VERSION,
  OPTIMISER_RECORD_KIND,
  OPTIMISER_TERMINAL_OUTCOME,
} from "./optimiserPlanConstants.js";
import { resolveLeverState, resolveSeatingMatch } from "./optimiserPlanMatching.js";
import { resolveLeverApplyMap } from "./optimiserPlanLeverApply.js";
import { leverLabel, leverTitle } from "./optimiserLeverOrder.js";
import { resolveLeverVerdict } from "./optimiserLeverVerdict.js";
import {
  PLACEMENT_BLOCKED_STATUS,
  PLACEMENT_CREDIBILITY,
  assessPlacementPlausibility,
  subwooferGroupCounts,
} from "./placementPlausibilityAuthority.js";
import { describePlacementMove } from "./placementMoveAuthority.js";
import {
  BASELINE_PARITY_COPY,
  BASELINE_PARITY_STATUS,
  parityBlocksApply,
} from "./optimiserBaselineAuthority.js";
import { resolveApplyProvenance } from "./optimiserApplyProvenance.js";

/**
 * The saved baseline-parity record. A result saved BEFORE parity was recorded
 * has no usable parity: it is reported as UNKNOWN and nothing may be applied
 * from it until it has been re-run from the completed production authority.
 */
function savedBaselineParity(plan) {
  const saved = plan?.baselineParity || plan?.identity?.baselineParity || null;
  if (saved && saved.status) return saved;
  return {
    status: BASELINE_PARITY_STATUS.UNKNOWN,
    reasons: [],
    trace: null,
    requiresBassCalculation: true,
    statusLabel: BASELINE_PARITY_COPY.UNKNOWN_STATUS,
    message: null,
  };
}

/** Why a lever's Apply is withheld when parity does not hold. */
function parityBlockedReason(parity) {
  return parity?.message
    || "This optimiser result was saved before baseline parity was recorded, so no change can be applied from it.";
}

/**
 * @param {object} params
 * @param {object|null} params.plan - the saved plan
 * @param {string|null} params.currentDesignFingerprint - fingerprint of the open design
 * @param {Array} params.instances - current subwooferInstances
 * @returns {object} resolved plan view
 */
export function resolveOptimiserPlanStatus({
  plan = null,
  currentDesignFingerprint = null,
  instances = [],
  seatingPositions = [],
} = {}) {
  if (!plan) {
    return {
      status: OPTIMISER_PLAN_STATUS.ABSENT,
      baselineParity: null,
      evidenceMessage: NO_EVALUATED_OPTIMISER_CHANGES,
      recordKind: null,
      terminalOutcome: null,
      run: null,
      planVersion: null,
      projectId: null,
      versionId: null,
      target: null,
      staleReason: null,
      calibrationEvidence: null,
      calibrationDecision: null,
      decisionApplied: false,
      electronicApplyDecision: null,
      levers: [],
      individualEffectsEvaluated: false,
      baseline: null,
      combined: null,
      combinedEffect: null,
      combinedTradeOff: null,
      predicted: null,
      appliedCount: 0,
      disabledCount: 0,
      notes: [],
      savedAt: null,
      candidateId: null,
      engineVersion: null,
      hierarchyGateDiagnostics: null,
      searchStatus: null,
    };
  }

  // Schema guard: evidence saved without a version, or under an older one, is
  // NOT reinterpreted. No lever is fabricated from evidence we cannot read.
  const savedVersion = Number(plan.planVersion);
  if (!Number.isFinite(savedVersion) || savedVersion < OPTIMISER_PLAN_VERSION) {
    return {
      status: OPTIMISER_PLAN_STATUS.UNSUPPORTED,
      evidenceMessage: OPTIMISER_EVIDENCE_UNAVAILABLE,
      recordKind: plan.recordKind || null,
      terminalOutcome: plan.terminalOutcome || null,
      run: plan.run || null,
      planVersion: Number.isFinite(savedVersion) ? savedVersion : null,
      projectId: plan.projectId || null,
      versionId: plan.versionId || null,
      target: plan.target || null,
      // The run's compact cross-quantity audit trail, retained with the saved
      // plan. Developer diagnostics only; absent on a plan saved before the
      // trail existed.
      crossQuantityAudit: plan.crossQuantityAudit || null,
      coordinatedSummary: plan.coordinatedSummary || null,
      hierarchyGateDiagnostics: plan.hierarchyGateDiagnostics || null,
      searchStatus: plan.searchStatus || null,
      staleReason: null,
      // The evidence is kept even when the payload version cannot be read: the
      // panel still reports what that run retained.
      calibrationEvidence: plan.calibrationEvidence || null,
      calibrationDecision: plan.calibrationDecision || null,
      decisionApplied: plan.decisionApplied === true,
      electronicApplyDecision: plan.electronicApplyDecision || null,
      levers: [],
      individualEffectsEvaluated: false,
      baseline: null,
      combined: null,
      combinedEffect: null,
      combinedTradeOff: null,
      predicted: null,
      appliedCount: 0,
      disabledCount: 0,
      notes: [],
      savedAt: plan.savedAt || null,
      candidateId: plan.candidateId || null,
      engineVersion: plan.engineVersion || null,
    };
  }

  const savedFingerprint = plan.designFingerprint || null;
  let status = OPTIMISER_PLAN_STATUS.CURRENT;
  let staleReason = null;

  // ── Apply provenance ──
  // When the fingerprint mismatches, check whether the change came from ADI's
  // own confirmed recommendation. A verified apply record whose
  // resultingDesignFingerprint matches the current design keeps the plan
  // CURRENT (the panel stays visible with the actual RP22 improvement). A
  // pending or incomplete record (recalc in progress or failed) also keeps
  // the plan CURRENT but marks verification as unfinished. Only a genuine
  // unrelated design change falls through to STALE.
  const provenance = resolveApplyProvenance(plan, currentDesignFingerprint);
  const appliedVerified = provenance.status === "verified";
  const appliedPending = provenance.status === "pending";
  const appliedIncomplete = provenance.status === "incomplete";
  const undoneVerified = provenance.undoneVerified === true;
  const undoneRecord = provenance.undoneRecord || null;

  if (!savedFingerprint || !currentDesignFingerprint) {
    status = OPTIMISER_PLAN_STATUS.STALE;
    staleReason = "The design this optimiser result belongs to could not be confirmed — re-evaluation required.";
  } else if (savedFingerprint !== currentDesignFingerprint) {
    if (appliedVerified || appliedPending || appliedIncomplete) {
      // The fingerprint mismatch is explained by ADI's own apply. Keep the
      // plan CURRENT so the panel stays visible. The run is spent — further
      // applies from this run are disabled below.
      status = OPTIMISER_PLAN_STATUS.CURRENT;
    } else {
      status = OPTIMISER_PLAN_STATUS.STALE;
      staleReason = "The design has changed since this optimiser result was evaluated — re-evaluation required.";
    }
  }

  const planStale = status === OPTIMISER_PLAN_STATUS.STALE;

  // ── A run that completed WITHOUT an actionable plan ──
  // The terminal outcome is a first-class status, never "no evidence": the run
  // evidence is stated as read, the levers stay empty, and no change is offered
  // for application. A design change still decides staleness first, so a
  // terminal record belonging to another design state asks for re-evaluation.
  const terminalOutcome = plan.terminalOutcome || null;
  if (!planStale && terminalOutcome) {
    const terminalStatus = terminalOutcome === OPTIMISER_TERMINAL_OUTCOME.FAILED
      ? OPTIMISER_PLAN_STATUS.FAILED
      : terminalOutcome === OPTIMISER_TERMINAL_OUTCOME.NO_USEFUL_IMPROVEMENT
        ? OPTIMISER_PLAN_STATUS.NO_USEFUL_IMPROVEMENT
        : terminalOutcome === OPTIMISER_TERMINAL_OUTCOME.NON_ACTIONABLE_WINNER
          ? OPTIMISER_PLAN_STATUS.NON_ACTIONABLE_WINNER
          : terminalOutcome === OPTIMISER_TERMINAL_OUTCOME.EVALUATION_INCOMPLETE
            // An incomplete run is a first-class state, not an absent one: its
            // evidence (and the reason it is incomplete) survives refresh/reopen.
            ? OPTIMISER_PLAN_STATUS.INCOMPLETE
            : OPTIMISER_PLAN_STATUS.ABSENT;
    return {
      status: terminalStatus,
      evidenceMessage: null,
      recordKind: plan.recordKind || null,
      terminalOutcome,
      // The run's compact cross-quantity audit trail, retained with the saved
      // plan. Developer diagnostics only.
      crossQuantityAudit: plan.crossQuantityAudit || null,
      coordinatedSummary: plan.coordinatedSummary || null,
      seatingAlternatives: Array.isArray(plan.seatingAlternatives) ? plan.seatingAlternatives : [],
      hierarchyGateDiagnostics: plan.hierarchyGateDiagnostics || null,
      searchStatus: plan.searchStatus || null,
      // Why the run ended, when it ended in a failure that must be stated:
      // { status, category, message, publicationError, at }. Null for a run that
      // finished and saved.
      failure: plan.failure || plan.run?.failure || null,
      // The secondary recommendation publication's own outcome. Diagnostic only:
      // it never decides this state, and a refused publication is never a failure
      // of a run whose plan is saved here.
      recommendationPublication: plan.recommendationPublication || null,
      baselineParity: savedBaselineParity(plan),
      run: plan.run || null,
      planVersion: savedVersion,
      projectId: plan.projectId || null,
      versionId: plan.versionId || null,
      target: plan.target || null,
      staleReason: null,
      // No levers: a rejected candidate is never presented as an available change.
      levers: [],
      individualEffectsEvaluated: false,
      calibrationEvidence: plan.calibrationEvidence || null,
      calibrationDecision: plan.calibrationDecision || null,
      decisionApplied: plan.decisionApplied === true,
      baseline: plan.baseline || null,
      layoutCounts: plan.layoutCounts || null,
      combined: null,
      combinedEffect: null,
      combinedTradeOff: null,
      predicted: null,
      appliedCount: 0,
      disabledCount: 0,
      // Terminal non-assessable candidate rejections — diagnostic evidence only,
      // never engineering values, never a run failure. Engineering Mode may show
      // these; normal dealer workflow never sees raw validator errors for them.
      nonAssessableCandidates: Array.isArray(plan.nonAssessableCandidates)
        ? plan.nonAssessableCandidates
        : (Array.isArray(plan.run?.nonAssessableCandidates)
          ? plan.run.nonAssessableCandidates
          : []),
      notes: Array.isArray(plan.notes) ? plan.notes : [],
      savedAt: plan.savedAt || null,
      candidateId: plan.candidateId || null,
      engineVersion: plan.engineVersion || null,
      firstEvaluationIssue: plan.firstEvaluationIssue || plan.run?.firstEvaluationIssue || null,
    };
  }

  const decisions = plan.leverDecisions || {};

  const levers = OPTIMISER_LEVER_ORDER
    .filter((leverKey) => plan.levers?.[leverKey])
    .map((leverKey) => {
      const lever = plan.levers[leverKey];
      const disabled = decisions[leverKey]?.disabled === true;
      const state = resolveLeverState({ lever, leverKey, instances, seatingPositions, disabled, planStale });
      return {
        key: leverKey,
        label: leverLabel(leverKey) || OPTIMISER_LEVER_LABEL[leverKey],
        title: leverTitle(leverKey),
        evidenceStatus: lever.evidenceStatus || null,
        evidenceLabel: lever.evidenceStatus
          ? OPTIMISER_EVIDENCE_STATUS_LABEL[lever.evidenceStatus] || null
          : null,
        evaluated: lever.evaluated === true,
        notEvaluated: lever.notEvaluated === true,
        notEvaluatedReason: lever.notEvaluatedReason || null,
        sourceCandidateId: lever.sourceCandidateId || null,
        effect: lever.effect || null,
        effectLabel: lever.effect ? null : INDIVIDUAL_EFFECT_NOT_EVALUATED,
        changes: Array.isArray(lever.changes) ? lever.changes : [],
        reason: lever.reason || null,
        tradeOff: lever.tradeOff || null,
        // Seating-specific evidence: the evaluated movement and whether its
        // destination positions are legal. Null for every other lever.
        seating: lever.seating || null,
        validation: lever.validation || null,
        // Placement-specific evidence: whether the evaluated movement is a
        // practical, wall-based one, the reason when it is not, and the physical
        // move stated in installer words rather than coordinates.
        practical: lever.practical ?? null,
        theoreticalReason: lever.theoreticalReason || null,
        movementLabel: lever.movementLabel || null,
        lateralSymmetryVerified: lever.lateralSymmetryVerified === true,
        disabled,
        state,
        stateLabel: OPTIMISER_LEVER_STATE_LABEL[state] || state,
      };
    });

  // Individual apply/undo availability, resolved against the CURRENT design for
  // every lever. A lever is only applyable on its own when its own effect was
  // evaluated and the plan still belongs to this design.
  const applyLevers = {};
  for (const [leverKey, lever] of Object.entries(plan.levers || {})) {
    applyLevers[leverKey] = { ...lever, disabled: decisions[leverKey]?.disabled === true };
  }
  const leverApplyMap = resolveLeverApplyMap({ levers: applyLevers, planStatus: status, instances, seatingPositions });
  for (const lever of levers) {
    const applyState = leverApplyMap[lever.key] || null;
    // A lever that makes the limiting result worse is never applyable, whatever
    // the apply map says. The verdict is the only authority for that gate.
    const verdict = resolveLeverVerdict({
      effect: lever.effect || null,
      baseline: plan.baseline || null,
      tested: lever.evaluated === true,
      notTestedReason: lever.notEvaluatedReason || null,
    });
    lever.verdict = verdict.verdict;
    lever.verdictLabel = verdict.label;
    lever.verdictSummary = verdict.summary;
    lever.limitingMetric = verdict.limitingKey;
    const applyBlockedByVerdict = applyState?.canApply === true && !verdict.applyAllowed;
    lever.canApply = applyState?.canApply === true && verdict.applyAllowed === true;
    lever.applyLabel = applyState?.applyLabel || null;
    lever.applyBlockedReason = applyBlockedByVerdict
      ? verdict.summary
      : (applyState?.applyBlockedReason || null);
    lever.canUndo = applyState?.canUndo === true;
    lever.undoLabel = applyState?.undoLabel || null;

    // ── The final professional plausibility gate (placement) ──
    // A mathematical improvement is not a recommendation. Placement is judged by
    // what it would physically do to THIS layout: a change that breaks the
    // layout's symmetry, that damages another metric, or that cannot be stated as
    // one credible move is never offered, never badged and never applyable —
    // whatever the mathematical verdict says. Read-only: it evaluates nothing.
    lever.plausibility = null;
    // A movement outside the practical envelope keeps its own stated handling.
    if (lever.key === OPTIMISER_LEVER.PLACEMENT && lever.practical !== false) {
      const counts = plan.layoutCounts || subwooferGroupCounts(instances, null);
      const plausibility = assessPlacementPlausibility({
        effect: lever.effect || null,
        baseline: plan.baseline || null,
        move: describePlacementMove({ changes: lever.changes || [], layoutCounts: counts, lateralSymmetryVerified: lever.lateralSymmetryVerified }),
        layoutCounts: counts,
        lateralSymmetryVerified: lever.lateralSymmetryVerified,
      });
      if (plausibility.credibility !== PLACEMENT_CREDIBILITY.APPROVED) {
        lever.plausibility = {
          credibility: plausibility.credibility,
          status: plausibility.status,
          note: plausibility.suitabilityNote,
        };
        lever.canApply = false;
        lever.applyBlockedReason = plausibility.suitabilityNote || lever.applyBlockedReason;
        lever.verdictLabel = plausibility.credibility === PLACEMENT_CREDIBILITY.SUPPRESSED
          ? PLACEMENT_BLOCKED_STATUS
          : plausibility.status;
        lever.verdictSummary = plausibility.suitabilityNote || lever.verdictSummary;
      }
    }
  }

  const appliedCount = levers.filter((lever) => lever.state === OPTIMISER_LEVER_STATE.APPLIED).length;
  const disabledCount = levers.filter((lever) => lever.state === OPTIMISER_LEVER_STATE.DISABLED).length;

  // ── Parity gate ────────────────────────────────────────────────────────
  // The optimiser baseline must BE the published bass result. When parity was
  // never established — missing, mismatched, or not recorded — no lever from
  // this result is applyable: the designer re-runs from the completed bass
  // calculation instead. This is the single gate every Apply surface reads.
  const baselineParity = savedBaselineParity(plan);
  if (parityBlocksApply(baselineParity)) {
    for (const lever of levers) {
      lever.canApply = false;
      lever.applyBlockedReason = parityBlockedReason(baselineParity);
    }
  }

  // ── Run spent gate ──
  // Once ANY recommendation from this run has been applied (verified, pending,
  // or incomplete — and even if later undone), the run is spent. Every
  // remaining Apply control is disabled until ADI is re-run. The applied
  // lever's Undo stays available (the existing undo logic handles it), but no
  // new lever can be applied from this run.
  const runSpent = provenance.hasAppliedRecord;
  const SPENT_REASON = "This run's recommendations have been applied.";
  if (runSpent) {
    for (const lever of levers) {
      if (lever.canApply) {
        lever.canApply = false;
        lever.applyBlockedReason = lever.applyBlockedReason || SPENT_REASON;
      }
    }
  }

  // ── Seating restored to original coordinates ──
  // When the current seat positions match the recommendation's original (fromY)
  // coordinates AND there is a historical apply record for this run's seating
  // lever (undoneAt still null), the recommendation was applied historically but
  // the design has returned to its original seating. This is a design-coordinate
  // match, NOT a verified Undo: undoneAt/undoVerification are not populated, and
  // no Apply/Undo is offered. The historical analysis and verified Apply result
  // are retained for reference. No acoustic calculation is changed.
  const seatingLever = levers.find((l) => l.key === OPTIMISER_LEVER.SEATING) || null;
  if (seatingLever && provenance.appliedLeverKeys.includes(OPTIMISER_LEVER.SEATING)) {
    const seatingMatch = resolveSeatingMatch(
      plan.levers?.[OPTIMISER_LEVER.SEATING] || {},
      seatingPositions,
    );
    if (seatingMatch.restoredToOriginal) {
      seatingLever.state = OPTIMISER_LEVER_STATE.RESTORED;
      seatingLever.stateLabel =
        OPTIMISER_LEVER_STATE_LABEL[OPTIMISER_LEVER_STATE.RESTORED]
        || OPTIMISER_LEVER_STATE.RESTORED;
      seatingLever.canApply = false;
      seatingLever.canUndo = false;
      seatingLever.applyBlockedReason = null;
    }
  }

  // ── Undone and verified ──
  // When a verified Undo record exists for this run's lever and the restored
  // fingerprint matches the current design, the lever is in the
  // UNDONE_VERIFIED state. This is distinct from RESTORED (coordinate match
  // only): a verified Undo carries undoVerification.status === "verified".
  // No Apply/Undo is offered; the original recommendation and verified Apply
  // result are retained as historical evidence. No acoustic calculation is
  // changed.
  if (undoneVerified && undoneRecord?.leverKey) {
    const undoneLever = levers.find((l) => l.key === undoneRecord.leverKey) || null;
    if (undoneLever) {
      undoneLever.state = OPTIMISER_LEVER_STATE.UNDONE_VERIFIED;
      undoneLever.stateLabel =
        OPTIMISER_LEVER_STATE_LABEL[OPTIMISER_LEVER_STATE.UNDONE_VERIFIED]
        || OPTIMISER_LEVER_STATE.UNDONE_VERIFIED;
      undoneLever.canApply = false;
      undoneLever.canUndo = false;
      undoneLever.applyBlockedReason = null;
    }
  }

  return {
    status,
    evidenceMessage: null,
    recordKind: plan.recordKind || OPTIMISER_RECORD_KIND.PLAN,
    terminalOutcome: null,
    // The run's compact cross-quantity audit trail, retained with the saved
    // plan. Developer diagnostics only; null when this run recorded none.
    crossQuantityAudit: plan.crossQuantityAudit || null,
    coordinatedSummary: plan.coordinatedSummary || null,
    seatingAlternatives: Array.isArray(plan.seatingAlternatives) ? plan.seatingAlternatives : [],
    // A publication the run could not complete travels with the record it belongs
    // to, so the panel states the failure rather than a silent success.
    failure: plan.failure || plan.run?.failure || null,
    // The secondary recommendation publication's own outcome — diagnostic only,
    // never a run failure and never a readiness input.
    recommendationPublication: plan.recommendationPublication || null,
    run: plan.run || null,
    planVersion: savedVersion,
    projectId: plan.projectId || null,
    versionId: plan.versionId || null,
    target: plan.target || null,
    staleReason,
    levers,
    individualEffectsEvaluated: plan.individualEffectsEvaluated === true,
    baselineParity,
    // Apply provenance: the durable record of what ADI applied and the
    // verified post-recalc RP22 levels. Read by the results panel to show the
    // actual improvement and to disable further applies.
    appliedVerified,
    appliedPending,
    appliedIncomplete,
    runSpent,
    appliedVerification: appliedVerified ? provenance.verifiedRecord?.verification || null : null,
    appliedLeverKeys: provenance.appliedLeverKeys || [],
    // Verified Undo provenance: the durable record of an ADI Undo that was
    // verified by the recalculation, with the restored P19/P20 levels. Read by
    // the results panel to show the restored state. Distinct from RESTORED.
    undoneVerified,
    undoneVerification: undoneVerified ? undoneRecord?.undoVerification || null : null,
    // The calibration evidence this run retained, read by the panel's
    // calibration section and its tested-ledger rows.
    calibrationEvidence: plan.calibrationEvidence || null,
    // The run's own measured runtime cost, in the budget's named stages.
    // Measurement only: it is read inside the developer diagnostics level and no
    // value in it decides anything.
    runtimeBreakdown: plan.runtimeBreakdown || null,
    // The V2 engine revision that executed the run. Diagnostic only.
    engineRevision: plan.engineRevision || null,
    // What ADI did with the calibration levers, and why: the decision saved with
    // the run, so the panel states it after a refresh instead of guessing.
    calibrationDecision: plan.calibrationDecision || null,
    decisionApplied: plan.decisionApplied === true,
    electronicApplyDecision: plan.electronicApplyDecision || null,
    baseline: plan.baseline || null,
    // The subwoofer census the run evaluated, so every surface can judge the
    // evaluated move against the layout it was measured in.
    layoutCounts: plan.layoutCounts || null,
    combined: plan.combined
      ? {
        candidateId: plan.combined.candidateId || null,
        coordinates: plan.combined.coordinates || null,
        tuning: Array.isArray(plan.combined.tuning) ? plan.combined.tuning : [],
        effect: plan.combined.effect || null,
        seats: Array.isArray(plan.combined.seats) ? plan.combined.seats : [],
        tradeOff: plan.combined.tradeOff || null,
        // What the winning candidate actually changed, component by component.
        components: plan.combined.components || null,
      }
      : null,
    combinedEffect: plan.combined?.effect || null,
    combinedTradeOff: plan.combined?.tradeOff || null,
    predicted: plan.combined?.effect
      ? {
        p20Level: plan.combined.effect.p20Level,
        p20DeltaDb: plan.combined.effect.p20DeltaDb,
        p19VariationDb: plan.combined.effect.p19VariationDb,
        p19DeltaDb: plan.combined.effect.p19DeltaDb,
        worstSeatId: plan.combined.effect.worstSeatId,
        worstFrequencyHz: plan.combined.effect.worstFrequencyHz,
        p14DeltaDb: plan.combined.effect.p14DeltaDb,
        outputDeltaDb: plan.combined.effect.outputDeltaDb,
      }
      : null,
    appliedCount,
    disabledCount,
    notes: Array.isArray(plan.notes) ? plan.notes : [],
    savedAt: plan.savedAt || null,
    candidateId: plan.candidateId || null,
    engineVersion: plan.engineVersion || null,
    // The hierarchy gate decision and per-category search status, preserved
    // for an actionable plan so the panel states the same gate decision and
    // search evidence after refresh/reopen.
    hierarchyGateDiagnostics: plan.hierarchyGateDiagnostics || null,
    searchStatus: plan.searchStatus || null,
    firstEvaluationIssue: plan.firstEvaluationIssue || null,
  };
}