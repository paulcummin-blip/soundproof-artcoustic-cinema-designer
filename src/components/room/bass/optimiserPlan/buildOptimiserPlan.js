// buildOptimiserPlan.js
// ---------------------------------------------------------------------------
// Builds the persisted ADI Optimisation Plan from an EVALUATED optimiser run.
//
// Rules this builder obeys:
//   - It never invents a recommended value. Every value written here was
//     produced by the optimiser's own confirmed candidates.
//   - A lever's own effect is taken from its OWN confirmed candidate result.
//     When no lever-only evaluation exists, the effect is null and the fact is
//     recorded (rule 6) — the combined candidate's improvement is never
//     attributed to a single lever.
//   - Only levers whose evaluated values actually CHANGE are included.
//   - Unchanged levers are omitted, so an "Applied" state can never be claimed
//     for a lever the optimiser did not propose to change.
// ---------------------------------------------------------------------------

import {
  OPTIMISER_LEVER,
  OPTIMISER_LEVER_EVIDENCE,
  OPTIMISER_LEVER_ORDER,
  OPTIMISER_PLAN_VERSION,
  POLARITY_NOT_EVALUATED_REASON,
} from "./optimiserPlanConstants.js";
import { existingTradeOff, leverEffectFrom, summariseResult, summariseSeats } from "./optimiserPlanMetrics.js";
import { buildAcousticDelayEvidence, buildAlignmentCurves } from "../improveBassV2/acousticDelayAlignment.js";
import { activeInstances, instanceById, polarityLabel, resolveAppliedMap } from "./optimiserPlanMatching.js";
import {
  buildSeatingComponent,
  buildSeatingMovement,
  seatingDestinationsValid,
} from "./optimiserSeatingEvidence.js";
import { describePlacementMove } from "./placementMoveAuthority.js";
import { subwooferGroupCounts } from "./placementPlausibilityAuthority.js";
import { buildCalibrationEvidence } from "./optimiserCalibrationEvidence.js";
import { buildCoordinatedSummary } from "./coordinatedSummary.js";
import { buildSearchStatusEvidence } from "./searchStatusEvidence.js";
import { buildCombinedElectronicLever } from "./combinedElectronicLever.js";

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);
const round = (value, digits = 2) => (value == null ? null : Number(Number(value).toFixed(digits)));

/** Human label for an affected subwoofer: its group and its position in it. */
function describeSub(instances, instance) {
  if (!instance) return null;
  const group = instance.legacyGroup === "front" || instance.legacyGroup === "rear"
    ? instance.legacyGroup
    : null;
  if (!group) return instance.id || null;
  const peers = activeInstances(instances).filter((candidate) => candidate?.legacyGroup === group);
  const index = peers.findIndex((candidate) => candidate?.id === instance.id);
  const groupLabel = group === "front" ? "Front" : "Rear";
  return index >= 0 ? `${groupLabel} sub ${index + 1}` : `${groupLabel} sub`;
}

/** Pair a confirmed candidate's per-source tuning with the current instances. */
function pairTuning(tuning, instances) {
  const active = activeInstances(instances);
  const rows = [];
  (Array.isArray(tuning) ? tuning : []).forEach((entry, index) => {
    const instance = entry?.sourceId != null
      ? instanceById(instances, entry.sourceId)
      : active[index] || null;
    if (!instance) return;
    rows.push({ instance, entry });
  });
  return rows;
}

/** Normalised polarity of a tuning entry or subwoofer instance. */
function polarityOf(entry) {
  return Number(entry?.polarity) < 0 || Number(entry?.polarity) === 180 ? -1 : 1;
}

/**
 * The COMBINED candidate's own tuning, paired with the current instances.
 * Every value here is the candidate's own evaluated value. `phaseControlDeg` is
 * persisted only when the candidate states it, and is never exposed as a lever.
 */
function combinedTuning(result, instances) {
  const rows = pairTuning(result?.appliedTuning || result?.tuning || [], instances);
  return rows.map(({ instance, entry }) => {
    const fromPolarity = polarityOf(instance);
    const toPolarity = polarityOf(entry);
    const fromDelayMs = num(instance.delayMs) ?? 0;
    const toDelayMs = num(entry.delayMs) ?? 0;
    const fromGainDb = num(instance.gainDb) ?? 0;
    const toGainDb = num(entry.gainDb) ?? 0;
    return {
      subId: instance.id,
      label: describeSub(instances, instance),
      group: instance.legacyGroup || null,
      fromDelayMs: round(fromDelayMs, 2),
      toDelayMs: round(toDelayMs, 2),
      fromGainDb: round(fromGainDb, 2),
      toGainDb: round(toGainDb, 2),
      fromPolarity,
      toPolarity,
      fromLabel: polarityLabel(fromPolarity),
      toLabel: polarityLabel(toPolarity),
      phaseControlDeg: num(entry.phaseControlDeg),
      changed: fromPolarity !== toPolarity
        || Math.abs(toDelayMs - fromDelayMs) >= 0.1
        || Math.abs(toGainDb - fromGainDb) >= 0.1,
    };
  });
}

function placementChanges({ positionResult, instances, lateralSymmetryVerified }) {
  const coordinates = positionResult?.positionCoordinates || positionResult?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length === 0) return [];
  const active = activeInstances(instances);
  if (active.length !== coordinates.length) return [];
  const changes = [];
  coordinates.forEach((coordinate, index) => {
    const instance = active[index];
    const fromX = num(instance?.position?.x);
    const fromY = num(instance?.position?.y);
    const toX = num(coordinate?.x);
    const toY = num(coordinate?.y);
    if (fromX == null || fromY == null || toX == null || toY == null) return;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const distanceM = Math.sqrt(dx * dx + dy * dy);
    if (distanceM < (lateralSymmetryVerified ? 1e-9 : 0.01)) return;
    changes.push({
      lever: OPTIMISER_LEVER.PLACEMENT,
      subId: instance.id,
      label: describeSub(instances, instance),
      group: instance.legacyGroup || null,
      fromX, fromY,
      toX, toY,
      distanceMm: Math.round(distanceM * 1000),
      direction: describeDirection(dx, dy),
    });
  });
  return changes;
}

function describeDirection(dx, dy) {
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  if (horizontal) return dx > 0 ? "towards the room's right" : "towards the room's left";
  return dy > 0 ? "towards the rear wall" : "towards the screen wall";
}

function tuningChanges({ lever, result, instances, pick }) {
  const rows = pairTuning(result?.appliedTuning || result?.tuning || [], instances);
  const changes = [];
  for (const { instance, entry } of rows) {
    const change = pick({ instance, entry });
    if (change) changes.push(change);
  }
  return changes;
}

function delayChanges(result, instances) {
  return tuningChanges({
    lever: OPTIMISER_LEVER.DELAY,
    result,
    instances,
    pick: ({ instance, entry }) => {
      const fromMs = round(num(instance.delayMs) ?? 0, 2);
      const toMs = round(num(entry.delayMs) ?? 0, 2);
      if (toMs == null || Math.abs(toMs - fromMs) < 0.1) return null;
      return {
        lever: OPTIMISER_LEVER.DELAY,
        subId: instance.id,
        label: describeSub(instances, instance),
        group: instance.legacyGroup || null,
        fromMs, toMs,
      };
    },
  });
}

function gainChanges(result, instances) {
  return tuningChanges({
    lever: OPTIMISER_LEVER.GAIN,
    result,
    instances,
    pick: ({ instance, entry }) => {
      const fromDb = round(num(instance.gainDb) ?? 0, 2);
      const toDb = round(num(entry.gainDb) ?? 0, 2);
      if (toDb == null || Math.abs(toDb - fromDb) < 0.1) return null;
      return {
        lever: OPTIMISER_LEVER.GAIN,
        subId: instance.id,
        label: describeSub(instances, instance),
        group: instance.legacyGroup || null,
        fromDb, toDb,
      };
    },
  });
}

function polarityChanges(result, instances) {
  return tuningChanges({
    lever: OPTIMISER_LEVER.POLARITY,
    result,
    instances,
    pick: ({ instance, entry }) => {
      const from = Number(instance.polarity) < 0 || Number(instance.polarity) === 180 ? -1 : 1;
      const to = Number(entry.polarity) < 0 || Number(entry.polarity) === 180 ? -1 : 1;
      if (from === to) return null;
      return {
        lever: OPTIMISER_LEVER.POLARITY,
        subId: instance.id,
        label: describeSub(instances, instance),
        group: instance.legacyGroup || null,
        from, to,
        fromLabel: polarityLabel(from),
        toLabel: polarityLabel(to),
      };
    },
  });
}

/** Best confirmed PLACEMENT candidate — never the combined winner's tuning. */
function selectPositionResult(selection) {
  const winner = selection?.winner || null;
  if (winner?.isPositionCandidate && (winner.positionCoordinates || winner.coordinates)) return winner;
  const candidates = (selection?.confirmedResults || [])
    .filter((result) => result?.isPositionCandidate && result.candidateKind !== "current")
    .filter((result) => Array.isArray(result.positionCoordinates || result.coordinates));
  return candidates[0] || null;
}

/**
 * The SEATING lever: the listener movement the optimiser evaluated and confirmed
 * on its own. Built only from that confirmed result — an offset the run did not
 * evaluate is never presented as a change, and every seat row carries the exact
 * previous and evaluated position so the movement can be applied and undone.
 */
function seatingLever({ selection, baselineResult, seatingPositions, roomDims }) {
  const result = selection?.seatingResult || null;
  if (!result) return null;
  const movement = buildSeatingMovement({ seatingResult: result, seatingPositions });
  if (!movement || movement.changes.length === 0) return null;

  const destinations = seatingDestinationsValid({ changes: movement.changes, roomDims });
  const base = leverEffectFrom(result, baselineResult);
  if (!base) return null;
  const before = summariseResult(baselineResult);
  const after = summariseResult(result);

  return {
    lever: OPTIMISER_LEVER.SEATING,
    evidenceStatus: OPTIMISER_LEVER_EVIDENCE.EVALUATED,
    evaluated: true,
    notEvaluated: false,
    notEvaluatedReason: null,
    sourceCandidateId: result.candidateId || null,
    changes: movement.changes,
    effect: {
      ...base,
      p19LevelBefore: before?.p19Level ?? null,
      p19LevelAfter: after?.p19Level ?? null,
      p20LevelBefore: before?.p20Level ?? null,
      p20LevelAfter: after?.p20Level ?? null,
      p18DeltaHz: before?.achievedP18Hz != null && after?.achievedP18Hz != null
        ? Math.round((after.achievedP18Hz - before.achievedP18Hz) * 10) / 10
        : null,
    },
    reason: selection?.seatingMaterial?.reason || null,
    tradeOff: existingTradeOff(result),
    // The movement itself, stated once: how far, in which direction, whether the
    // whole block moved, and which seats it affected.
    seating: {
      seatingOffsetMm: movement.seatingOffsetMm,
      wholeBlockMoved: movement.wholeBlockMoved,
      seatsKnown: movement.seatsKnown,
      seatIds: movement.seatIds,
      movementLabel: movement.movementLabel,
    },
    // Destination validity is persisted, never re-decided on read.
    validation: {
      destinationsValid: destinations.valid,
      basis: destinations.basis,
      reason: destinations.reason,
    },
  };
}

/**
 * The combined candidate's ACTUAL components, stated so the winning change is
 * never inferred from a single lever. Every value comes from the candidate the
 * run confirmed; a component that did not change is recorded as unchanged rather
 * than substituted with a convenient one.
 */
function combinedComponents({ winner, instances, seatingPositions, coordinates }) {
  const tuning = combinedTuning(winner, instances);
  const seating = buildSeatingComponent({ winner, seatingPositions });
  const coordinatesKnown = Array.isArray(coordinates) && coordinates.length > 0;
  const from = winner?.combinedFrom || {};
  const calibrationRetuned = from.calibrationRetuned === true
    || from.phaseRetuned === true
    || from.delayRetuned === true
    || from.gainRetuned === true;
  const inseparable = [
    ...(calibrationRetuned ? ["calibration"] : []),
    ...(seating ? ["seating"] : []),
    ...(coordinatesKnown ? ["placement"] : []),
  ];
  return {
    calibrationRetuned,
    phaseRetuned: from.phaseRetuned === true,
    delayRetuned: from.delayRetuned === true,
    gainRetuned: from.gainRetuned === true,
    seating,
    placement: coordinatesKnown
      ? {
        sourceCandidateId: from.positionCandidateId || null,
        subCount: coordinates.length,
        coordinates: coordinates.map((coordinate) => ({
          x: num(coordinate?.x),
          y: num(coordinate?.y),
        })),
      }
      : null,
    // Only the tuning values that actually changed are listed as changes. An
    // unchanged delay, gain or polarity is never presented as a recommendation.
    changedTuning: tuning.filter((row) => row.changed),
    tuningUnchanged: tuning.length > 0 && tuning.every((row) => !row.changed),
    inseparable,
    applyPath: seating ? OPTIMISER_LEVER.SEATING : null,
  };
}

function normaliseDecisions(decisions) {
  const normalised = {};
  for (const leverKey of OPTIMISER_LEVER_ORDER) {
    if (decisions?.[leverKey]?.disabled === true) {
      normalised[leverKey] = { disabled: true, decidedAt: decisions[leverKey].decidedAt || null };
    }
  }
  return normalised;
}

/**
 * Build the plan. Returns null when the run produced no evaluated candidate.
 *
 * @param {object} params
 * @param {object} params.selection - evaluated V2 selection
 * @param {object} [params.baseline] - baseline result (defaults to selection.currentResult)
 * @param {object} params.identity - { projectId, versionId, designFingerprint,
 *   resultFingerprint, cacheKey, baseDesignFingerprint, target, engineVersion }
 * @param {Array} params.instances - current subwooferInstances
 * @param {object} [params.leverDecisions] - persisted designer decisions
 * @param {string[]} [params.notes] - extra factual notes
 * @returns {object|null}
 */
export function buildOptimiserPlan({
  selection,
  baseline = null,
  identity = {},
  instances = [],
  seatingPositions = [],
  roomDims = null,
  leverDecisions = {},
  notes = [],
  // The run's own calibration decision: what ADI applied (or held, and why). It
  // is recorded with the evidence so the panel states the same decision after a
  // refresh, and never re-derives one.
  calibrationDecision = null,
  decisionApplied = false,
  // The design's current crossover config and RSP authority, passed through to
  // the combined electronic lever so its before/after snapshots are captured
  // from the real design state at plan-build time.
  currentCrossover = null,
  rspAuthority = null,
  // The separate electronic Apply authorization record: when the run's guarded
  // auto-apply loop (applyValidatedSimulation) applies and verifies a candidate
  // that the overall recommendation selector did not choose, the durable record
  // of that decision — candidate, verified receipt, before/after settings, and
  // the supporting P19/P20 dB improvement — is carried here so the saved plan,
  // the published recommendation, and the completed UI all agree.
  electronicApplyDecision = null,
} = {}) {
  if (!selection || typeof selection !== "object") return null;
  const winner = selection.winner || null;
  // A run that confirmed no single winner can still have evaluated ONE lever on
  // its own — most often placement. That result is retained exactly as the run
  // produced it (never invented), so it can be offered, applied and undone like
  // any other lever. Every winner-specific block below stays empty in that case.
  const positionResult = selectPositionResult(selection);
  if (!winner && !positionResult) return null;

  const baselineResult = baseline || selection.currentResult || null;
  const baselineSummary = summariseResult(baselineResult);

  const levers = {};

  if (positionResult) {
    const lateralSymmetryVerified = positionResult.lateralSymmetryVerified === true;
    const changes = placementChanges({ positionResult, instances, lateralSymmetryVerified });
    if (changes.length > 0) {
      // Stated with the layout's own quantities — one front subwoofer is never
      // called "front subs".
      const move = describePlacementMove({
        changes,
        roomDims,
        lateralSymmetryVerified,
        layoutCounts: subwooferGroupCounts(instances, roomDims),
      });
      levers[OPTIMISER_LEVER.PLACEMENT] = {
        lever: OPTIMISER_LEVER.PLACEMENT,
        evidenceStatus: OPTIMISER_LEVER_EVIDENCE.EVALUATED,
        evaluated: true,
        notEvaluated: false,
        notEvaluatedReason: null,
        sourceCandidateId: positionResult?.candidateId || null,
        changes,
        effect: leverEffectFrom(positionResult, baselineResult),
        reason: selection?.positionOptimisation?.materialityReason
          || positionResult?.materialityReason || null,
        tradeOff: existingTradeOff(positionResult),
        // Practical, wall-based placement only. A movement off the mounting wall
        // is retained as evidence and marked theoretical: it is never offered as
        // default placement, and the reason is stated with the lever.
        practical: move?.practical !== false,
        theoreticalReason: move?.practical === false ? move.theoreticalReason : null,
        // The physical move in installer words — the designer never leads with
        // coordinates.
        movementLabel: move?.movementLabel || null,
        lateralSymmetryVerified,
      };
    }
  }

  const polarity = polarityChanges(winner, instances);
  if (polarity.length > 0) {
    levers[OPTIMISER_LEVER.POLARITY] = {
      lever: OPTIMISER_LEVER.POLARITY,
      // No polarity-only evaluation exists in the optimiser: this lever is
      // recorded because the COMBINED candidate inverts it. The exact value is
      // persisted, the effect is never claimed.
      evidenceStatus: OPTIMISER_LEVER_EVIDENCE.COMBINED_ONLY,
      evaluated: false,
      notEvaluated: true,
      notEvaluatedReason: POLARITY_NOT_EVALUATED_REASON,
      sourceCandidateId: winner.candidateId || null,
      changes: polarity,
      effect: null,
      reason: null,
      tradeOff: null,
    };
  }

  if (selection.calibrationResult) {
    const changes = delayChanges(selection.calibrationResult, instances);
    if (changes.length > 0) {
      levers[OPTIMISER_LEVER.DELAY] = {
        lever: OPTIMISER_LEVER.DELAY,
        evidenceStatus: OPTIMISER_LEVER_EVIDENCE.EVALUATED,
        evaluated: true,
        notEvaluated: false,
        notEvaluatedReason: null,
        sourceCandidateId: selection.calibrationResult?.candidateId || null,
        changes,
        effect: leverEffectFrom(selection.calibrationResult, baselineResult),
        reason: selection?.calibrationMaterial?.reason || null,
        tradeOff: existingTradeOff(selection.calibrationResult),
        // The best acoustic delay found by the grouped front/rear sweep: the
        // signed offset, the objective it serves, the canonical P19/P20 before
        // and after, the limiting seat and frequency, and the RSP before/after
        // curves re-read from the design's own captured transfers.
        alignment: buildAcousticDelayEvidence({
          calibrationResult: selection.calibrationResult,
          baselineResult,
          grouping: selection.calibrationDiagnostics?.grouping || null,
          groupedDelay: selection.calibrationResult?.groupedDelay || null,
          objectives: selection.objectives || null,
          changes,
          curves: buildAlignmentCurves({
            rawTransfer: selection.previewRawTransfers?.current || null,
            beforeTuning: baselineResult?.appliedTuning || null,
            afterTuning: selection.calibrationResult?.appliedTuning || null,
          }),
        }),
      };
    }
  }

  if (selection.gainResult) {
    const changes = gainChanges(selection.gainResult, instances);
    if (changes.length > 0) {
      levers[OPTIMISER_LEVER.GAIN] = {
        lever: OPTIMISER_LEVER.GAIN,
        evidenceStatus: OPTIMISER_LEVER_EVIDENCE.EVALUATED,
        evaluated: true,
        notEvaluated: false,
        notEvaluatedReason: null,
        sourceCandidateId: selection.gainResult?.candidateId || null,
        changes,
        effect: leverEffectFrom(selection.gainResult, baselineResult),
        reason: selection?.gainMaterial?.reason || null,
        tradeOff: existingTradeOff(selection.gainResult),
      };
    }
  }

  // ── Seating ── a real lever with its own confirmed evaluation, its own
  // persisted movement, and its own Apply/Undo path. Omitted entirely when the
  // seating search retained no evaluated movement.
  const seating = seatingLever({ selection, baselineResult, seatingPositions, roomDims });
  if (seating) levers[OPTIMISER_LEVER.SEATING] = seating;

  // ── Combined electronic ── the winning candidate's complete crossover +
  // per-source tuning payload, canonically confirmed as one joint change.
  // Built from the WINNER (not from selection.calibrationResult, which is a
  // separate delay-only candidate). Without this lever, a combined electronic
  // winner with no material individual lever makes the plan return null — the
  // run is then misclassified as "winning change not retained."
  // The lever is actionable when identity proof passes (same geometry,
  // current fingerprint, complete payload, no physical change): the combined
  // electronic apply path can reproduce the complete configuration. When proof
  // fails, actionable is false and the lever is retained for diagnostics.
  const combinedElectronic = buildCombinedElectronicLever({
    winner, instances, baselineResult, identity,
    currentCrossover,
    seatingPositions,
    rspAuthority: rspAuthority || {
      rspMode: null,
      manualRspY_m: null,
      manualRspX_m: null,
      designated_rsp_seat_id: null,
    },
  });
  if (combinedElectronic) levers[OPTIMISER_LEVER.COMBINED_ELECTRONIC] = combinedElectronic;

  if (Object.keys(levers).length === 0) return null;

  const individualEffectsEvaluated = OPTIMISER_LEVER_ORDER
    .some((leverKey) => levers[leverKey]?.effect != null);

  const planNotes = [...notes];
  if (!winner) {
    planNotes.push(
      "This run confirmed no single winning candidate. The one change it evaluated on its own is offered separately, with its own Apply and Undo.",
    );
  }
  if (!individualEffectsEvaluated) {
    planNotes.push(
      "Only the combined candidate was evaluated — no individual lever effects were recorded.",
    );
  }
  if (levers[OPTIMISER_LEVER.POLARITY] && !levers[OPTIMISER_LEVER.POLARITY].evaluated) {
    planNotes.push(
      "Polarity was evaluated only as part of the combined candidate — it has no individually evaluated effect.",
    );
  }

  const combinedCoordinates = winner?.positionCoordinates || winner?.coordinates || null;
  const components = combinedComponents({ winner, instances, seatingPositions, coordinates: combinedCoordinates });

  // The winning change is stated with its components. When the combined
  // candidate moved the seating but the seating search retained no separate
  // result, that is said plainly rather than left implicit.
  if (components.seating && !levers[OPTIMISER_LEVER.SEATING]) {
    planNotes.push(
      "The combined candidate moved the seating, but the seating search retained no separate result — its movement is recorded as combined evidence only.",
    );
  }
  if (components.inseparable.length > 1) {
    planNotes.push(
      `The combined candidate was evaluated as one change (${components.inseparable.join(" + ")}); those parts are recorded as one combined change.`,
    );
  }
  if (components.calibrationRetuned && components.tuningUnchanged) {
    planNotes.push(
      "The combined candidate retuned the calibration, but its delay, gain and polarity values are unchanged from the current tuning — no tuning change is offered.",
    );
  }

  // The calibration levers' own evidence, recorded from this run alone: what the
  // grouped delay and gain searches and the phase/polarity search produced, and
  // the run's own reason for accepting nothing. Persisted so the panel can prove
  // its calibration finding instead of asserting it.
  const calibrationEvidence = buildCalibrationEvidence({
    selection,
    baseline: baselineResult,
    appliedLevers: Object.keys(levers),
    calibrationDecision,
    decisionApplied,
  });

  return {
    planVersion: OPTIMISER_PLAN_VERSION,
    savedAt: new Date().toISOString(),
    // --- 1. source identity ---
    projectId: identity.projectId || null,
    versionId: identity.versionId || null,
    // The V2 engine revision that executed the run. Diagnostic only.
    engineRevision: identity.engineRevision || null,
    baseDesignFingerprint: identity.baseDesignFingerprint || null,
    designFingerprint: identity.designFingerprint || null,
    resultFingerprint: identity.resultFingerprint || null,
    cacheKey: identity.cacheKey || identity.designFingerprint || null,
    target: {
      p14TargetDb: num(identity.target?.p14TargetDb),
      targetKey: identity.target?.targetKey || null,
    },
    engineVersion: identity.engineVersion || winner?.algorithmVersion || null,
    // The published-authority parity record this plan was evaluated under. A
    // plan whose parity was never established may not be applied from.
    baselineParity: identity.baselineParity || null,
    candidateId: winner?.candidateId || positionResult?.candidateId || null,
    candidateKind: winner?.candidateKind
      || ((winner?.isPositionCandidate || (!winner && positionResult)) ? "position" : null),
    // --- 2. baseline result ---
    baseline: baselineSummary,
    // The subwoofer census of the layout this run evaluated: the evidence the
    // professional plausibility gate reads to know what counts as a symmetrical
    // layout. Read-only, and never used as a design input.
    layoutCounts: subwooferGroupCounts(instances, roomDims),
    // --- 3. combined winning candidate ---
    // Null when the run confirmed no single winner: the retained lever above is
    // then the whole offer, and no combined candidate is claimed.
    combined: winner ? {
      evaluated: true,
      candidateId: winner.candidateId || null,
      coordinates: Array.isArray(combinedCoordinates)
        ? combinedCoordinates.map((coordinate) => ({
          x: num(coordinate?.x),
          y: num(coordinate?.y),
        }))
        : null,
      tuning: combinedTuning(winner, instances),
      effect: leverEffectFrom(winner, baselineResult),
      seats: summariseSeats(winner),
      tradeOff: existingTradeOff(winner),
      // What the winning candidate actually changed, component by component.
      components,
    } : null,
    levers,
    // The per-lever calibration evidence this run retained (delay, gain,
    // polarity, phase): the candidate counts, the best confirmed candidate with
    // its canonical P19/P20 before and after, the lever's own signed value, and
    // the run's own reason for accepting nothing.
    calibrationEvidence,
    // The calibration decision itself, so a reopened plan states what ADI did and
    // why, without re-running the decision.
    calibrationDecision: calibrationDecision || null,
    decisionApplied: decisionApplied === true,
    // The separate electronic Apply authorization (applyValidatedSimulation):
    // the exact candidate that was applied, the verified receipt, and the
    // actual before/after crossover and tuning settings. Distinct from
    // calibrationDecision (the overall recommendation selector's decision) so a
    // small same-Level improvement applied by the separate path is never lost
    // from the durable record.
    electronicApplyDecision: electronicApplyDecision || null,
    individualEffectsEvaluated,
    leverDecisions: normaliseDecisions(leverDecisions),
    applied: resolveAppliedMap(levers, instances, seatingPositions),
    notes: planNotes,
    // The run's compact cross-quantity audit trail (run id, admitted scope, and
    // one lightweight receipt per cross-quantity finalist: admission, transfer,
    // proxy, confirmation outcome and final disposition). Retained with the plan
    // so a completed run can be diagnosed from saved evidence instead of console
    // logs. No response arrays, curves or tuning payloads — identity + outcome
    // labels only.
    crossQuantityAudit: selection?.crossQuantityAudit || null,
    // Phase 9B coordinated physical search summary — always present so a
    // completed plan states what happened to Phase 9B explicitly.
    coordinatedSummary: buildCoordinatedSummary(selection?.coordinatedDiagnostics),
    // ADI Stage D: calculated seating movements, information only (never applied).
    seatingAlternatives: Array.isArray(selection?.seatingAlternatives) ? selection.seatingAlternatives : [],
    // The hierarchy gate decision this run reached: electronics completion,
    // the confirmed electronic levels, the placement gate and the seating gate.
    // Persisted so a reopened plan states the SAME decision instead of
    // re-deriving one, and so the UI can show accurate search status.
    hierarchyGateDiagnostics: selection?.hierarchyGateDiagnostics || null,
    // Per-category search status built from the run's own diagnostics: Phase,
    // Delay, Gain, Crossover, Placement, Seating. Each carries a status and
    // an evaluated flag, so the UI shows a green dot ONLY for a genuinely
    // completed evaluation — never merely because the optimiser finished.
    searchStatus: buildSearchStatusEvidence({
      phaseDiagnostics: selection?.phaseDiagnostics || null,
      calibrationDiagnostics: selection?.calibrationDiagnostics || null,
      gainDiagnostics: selection?.gainDiagnostics || null,
      combinedDiagnostics: selection?.combinedDiagnostics || null,
      placementGate: selection?.hierarchyGateDiagnostics?.placementGate || false,
      seatingGate: selection?.hierarchyGateDiagnostics?.seatingGate || false,
      placementEvaluated: Boolean(positionResult),
      placementSearchStatus: selection?.hierarchyGateDiagnostics?.placementSearchStatus || null,
      seatingDiagnostics: selection?.seatingDiagnostics || null,
    }),
    // Compact electronic confirmation ledger: baseline + every confirmed
    // electronic finalist with its tested tuning, confirmed P19/P20, P14
    // output/headroom and individual rejection reasons. Evidence only.
    electronicConfirmationLedger: selection?.electronicConfirmationLedger || null,
  };
}

export { describeSub };