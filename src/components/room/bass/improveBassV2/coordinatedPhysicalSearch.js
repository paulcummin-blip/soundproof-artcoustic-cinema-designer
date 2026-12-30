// coordinatedPhysicalSearch.js
// Coordinated seating + subwoofer placement discovery for Improve Bass V2.
//
// PROBLEM THIS SOLVES
//   The existing V2 engine searches seating movements with the INSTALLED
//   subwoofer positions (Phase 9) and searches alternative subwoofer
//   positions with the INSTALLED seating (Phases A/B/C + global Stage 2). It
//   never explores COMBINATIONS of moved seating and newly positioned
//   subwoofers. A seating movement that performs poorly with the current
//   subs might perform exceptionally well with different sub positions
//   (the Room D interaction).
//
// WHAT THIS MODULE DOES
//   A bounded, designer-led coordinated physical search that:
//     1. Retains a DIVERSE spread of legal seating offsets — NOT pruned by
//        their performance with the installed sub arrangement.
//     2. For each, reconsiders subwoofer positions using the EXISTING
//        placement generation/screening (runPositionScreenPhase) for the
//        installed quantity AND existing Stage 1/2 finalists for cross
//        quantities (1, 2, 4), where available.
//     3. Computes raw acoustic transfers for every (placement × seating)
//        combination reusing the EXISTING fast seating-batch worker, which
//        prepares the source/room field ONCE per placement and reuses it
//        across all seating offsets.
//     4. Cheap proxy-screens every combination, shortlists a bounded set.
//     5. Retunes phase → delay → gain on each survivor's OWN raw transfer
//        (never inherits baseline tuning as the final result for a
//        physically different candidate) and canonically confirms it.
//
// WHAT THIS MODULE DOES NOT DO
//   - No new acoustic math. Every transfer, screening, tuning and
//     canonical evaluation goes through the existing V2 helpers.
//   - No replacement of runImproveBassV2. It is a candidate-generation
//     extension that feeds confirmed candidates into the same final
//     ranking, materiality and Primary-seat safety gates as every other
//     lever.
//   - Never auto-applies anything. The designer's layout is the unchanged
//     baseline; coordinated candidates only compete against it.
//
// CROSS-QUANTITY: this module searches the installed quantity AND any
// available practical Stage 1/2 finalists for 1, 2 and 4 subwoofers. Each
// cross-quantity finalist carries its own candidate-owned design context
// (source IDs, instances, model, coordinates) so the canonical evaluation
// binds tuning and evidence to the candidate, never to the installed
// instances. Missing quantity finalists are reported, not invented.
//
// OBSERVABILITY: every run records an explicit execution outcome —
// eligible/skipped/started/completed/incomplete — with the specific reason,
// elapsed time, quantity coverage, placement counts, combination counts,
// screening outcomes, confirmations and rejection reasons. No raw acoustic
// curves are retained.

import { runInWorker } from "./improveBassV2WorkerLifecycle.js";
import { runPositionScreenPhase } from "./improveBassV2Escalation.js";
import { allowsAutomaticPlacement, automaticPositionPhases } from './lateralPlacementPolicy.js';
import { generateSeatingCandidates } from "./seatingPositionSearch.js";
import { computeProxyCandidateMetrics } from "./proxyCandidateMetrics.js";
import { isSamePlacement } from "./improveBassV2Engine.js";
import { retuneFullCalibration, confirmCombinedCandidate } from "./combinedOptimisationSearch.js";
import { selectDiverseSeatingStates } from "./coordinatedDiversityPolicy.js";
import { selectQuantityAwarePlacements } from "./coordinatedPlacementSelection.js";
import { buildCandidateDesignContext, validationContextForCandidate } from "./candidateDesignContext.js";
import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { validateCoordinatedRspAuthority, attachRspAuthority } from "./coordinatedRspAuthority.js";
import { validateCandidateCabinets } from "../stage2/physicalCandidateGeometry.js";
import { isFrontWallPosition, mountedBottomHeightM } from "@/components/utils/subwooferMounting";

// Bounded search contract — a small, topology-diverse set so the search
// stays fast and the shortlist is cheap to confirm canonically.
const COORDINATED_MAX_SEATING_STATES = 5;   // diverse legal offsets retained
const COORDINATED_MAX_PLACEMENTS = 5;       // topology-diverse sub placements (all quantities)
const COORDINATED_SHORTLIST_SIZE = 6;       // survivors sent to electronic retune
const COORDINATED_SUPPORTED_QUANTITIES = [1, 2, 4];

/**
 * Run the coordinated physical search. Reuses the existing V2 worker,
 * placement screening, electronic retune and canonical confirmation.
 *
 * @param {object} ctx - engine context (see wiring in improveBassV2Engine.js)
 *   ctx.crossQuantityFinalists - { 1: [...], 2: [...], 4: [...] } Stage 2 finalists per quantity
 *   ctx.installedQuantity - the installed subwoofer count
 * @returns {Promise<{ coordinatedCandidates: Array, diagnostics: object }>}
 */
export async function runCoordinatedPhysicalSearch(ctx) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const diagnostics = {
    status: "skipped",
    eligible: false,
    skipReason: null,
    startedAt: null,
    elapsedMs: 0,
    gateInputs: {
      hasExistingAuthority: null,
      hasCurrentFinalist: null,
      hasEffectiveBaseline: null,
      hasCurrentTransfer: null,
    },
    installedQuantity: null,
    quantityCoverage: {},
    missingQuantities: [],
    quantityAvailableCounts: {},
    quantityEligibleCounts: {},
    quantityRetainedCounts: {},
    quantityExcludedByCap: {},
    placementsAvailable: {},
    placementsEligible: {},
    placementsRetained: [],
    placementsExcludedByCap: [],
    seatingOffsetsConsidered: 0,
    seatingStatesRetained: [],
    placementsGenerated: 0,
    combosEvaluated: 0,
    proxyScreened: [],
    survivors: [],
    confirmed: [],
    rejected: [],
    error: null,
  };

  const {
    worker, controller, isCancelled, isStale, metrics,
    bindConfirmation, validationContext,
    p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
    roomDims, subwooferInstances, seatingPositions, rspPosition,
    selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM,
    frontOrientation, rearOrientation,
    existingAuthority, effectiveBaseline, currentFinalist,
    onProgress,
    crossQuantityFinalists = {},
    installedQuantity = null,
    rspMode = null,
    designatedRspSeatId = null,
  } = ctx;

  diagnostics.installedQuantity = Number.isFinite(Number(installedQuantity))
    ? Number(installedQuantity)
    : (subwooferInstances || []).filter((i) => i?.enabled !== false).length || null;

  // ── 0. Record eligibility BEFORE branching ────────────────────────────
  // The gate is the same as the existing seating/combined phases: a
  // published baseline is required to compare against. Without it, the
  // final ranking has nothing to compare to.
  // GATE OUTCOME: capture each input the gate checked, BEFORE branching,
  // so a skipped run states which input was absent — not merely that it
  // was skipped. These are boolean presence flags, never raw transfers or
  // internal data.
  const hasCurrentTransfer = !!(currentFinalist?.sources?.length
    && effectiveBaseline?.length);
  diagnostics.gateInputs = {
    hasExistingAuthority: !!existingAuthority,
    hasCurrentFinalist: !!currentFinalist,
    hasEffectiveBaseline: !!(effectiveBaseline?.length),
    hasCurrentTransfer,
  };
  if (!existingAuthority || !currentFinalist || !effectiveBaseline?.length) {
    diagnostics.status = "skipped";
    diagnostics.eligible = false;
    diagnostics.skipReason = !existingAuthority
      ? "no_existing_authority"
      : !currentFinalist
        ? "no_current_finalist"
        : "no_effective_baseline";
    diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return { coordinatedCandidates: [], diagnostics };
  }

  diagnostics.eligible = true;
  diagnostics.startedAt = new Date().toISOString();

  // ── 0a. Validate the RSP authority BEFORE searching ────────────────────
  // The coordinated search moves ALL seats. The RSP must follow the SAME
  // authority the project uses. A seat_bound RSP with a missing or invalid
  // designated seat ID is rejected explicitly — it never silently resolves
  // to an unrelated position.
  const rspAuthority = validateCoordinatedRspAuthority({
    rspMode,
    designatedRspSeatId,
    seatingPositions,
    rspPosition,
  });
  diagnostics.rspAuthority = {
    valid: rspAuthority.valid,
    rspMode: rspAuthority.rspMode,
    designatedRspSeatId: rspAuthority.designatedRspSeatId,
    issues: rspAuthority.issues,
  };
  if (!rspAuthority.valid) {
    diagnostics.status = "skipped";
    diagnostics.skipReason = "invalid_rsp_authority";
    diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return { coordinatedCandidates: [], diagnostics };
  }

  // ── 1. Diverse legal seating states (NOT pruned by installed-sub proxy) ──
  const screenWall = "front";
  const allSeating = generateSeatingCandidates(seatingPositions, roomDims, screenWall);
  const validNonZero = allSeating.filter((c) => c.valid && c.offsetMm !== 0);
  diagnostics.seatingOffsetsConsidered = validNonZero.length;
  const seatingStates = selectDiverseSeatingStates(validNonZero, COORDINATED_MAX_SEATING_STATES);
  diagnostics.seatingStatesRetained = seatingStates.map((s) => s.offsetMm);
  if (seatingStates.length === 0) {
    diagnostics.status = "no_legal_seating";
    diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return { coordinatedCandidates: [], diagnostics };
  }

  // ── 2. Topology-diverse sub placements: installed-quantity + cross-qty ──
  // Installed-quantity placements come from the existing placement
  // generator/screener (runPositionScreenPhase). Cross-quantity placements
  // come from existing practical Stage 1/2 finalists, where available.
  // Each cross-quantity finalist carries its own candidate-owned design
  // context so tuning and evidence bind to the candidate, not the installed
  // instances.
  const placements = gatherDiversePlacements({
    subwooferInstances, roomDims, selectedSubModel,
    seatingPositions, rspPosition, subwooferBottomHeightM,
    currentFinalist,
    crossQuantityFinalists, frontOrientation, rearOrientation,
    installedQuantity: diagnostics.installedQuantity,
    supportedQuantities: COORDINATED_SUPPORTED_QUANTITIES,
  });
  diagnostics.placementsGenerated = placements.generated;
  diagnostics.placementsRetained = placements.retained.map((p) => ({
    id: p.id, phase: p.phase, quantity: p.quantity,
    familyId: p.familyId || null, coordinates: p.coordinates,
  }));
  diagnostics.quantityCoverage = placements.quantityCoverage;
  diagnostics.missingQuantities = placements.missingQuantities;
  diagnostics.quantityAvailableCounts = placements.availableCounts || {};
  diagnostics.quantityEligibleCounts = placements.eligibleCounts || {};
  diagnostics.quantityRetainedCounts = placements.quantityCoverage || {};
  diagnostics.quantityExcludedByCap = placements.excludedByCap || [];
  diagnostics.placementsAvailable = placements.availableCounts || {};
  diagnostics.placementsEligible = placements.eligibleCounts || {};
  diagnostics.placementsExcludedByCap = (placements.excludedByCap || []).map((p) => ({
    id: p.id, quantity: p.quantity, familyId: p.familyId || null,
    coordinates: p.coordinates, exclusionReason: p.exclusionReason || "cap_exceeded",
  }));

  if (placements.retained.length === 0) {
    diagnostics.status = "no_legal_placements";
    diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return { coordinatedCandidates: [], diagnostics };
  }

  if (isCancelled?.() || isStale?.()) {
    diagnostics.status = "cancelled";
    diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return { coordinatedCandidates: [], diagnostics };
  }

  // ── 3. Raw transfers per (placement × seating) via the batch worker ──────
  // The seating-batch worker prepares the source/room modal field ONCE per
  // placement finalist and reuses it across all seating offsets, so this is
  // one batch call per placement — the same fast path the existing seating
  // phase uses, applied to each topology-diverse sub placement.
  // For cross-quantity placements, the candidate's own source IDs are
  // injected into the finalist sources so buildStage2Sources preserves them.
  const combos = [];
  for (let pi = 0; pi < placements.retained.length; pi++) {
    if (isCancelled?.() || isStale?.()) {
      diagnostics.status = "cancelled";
      diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      return { coordinatedCandidates: [], diagnostics };
    }
    const placement = placements.retained[pi];
    onProgress?.("coordinating", `Coordinated search: placement ${pi + 1}/${placements.retained.length}`, pi, placements.retained.length);

    // ── 3a. PHYSICAL VALIDATION GATE ──────────────────────────────────────
    // Every retained placement is physically validated through the existing
    // cabinet-boundary + cabinet-overlap authorities BEFORE it enters the
    // seating-batch worker. A placement whose cabinets cross a wall or
    // intersect is rejected with a stable reason (cabinet-boundary /
    // cabinet-overlap) recorded in diagnostics — it can never reach
    // electronic optimisation, canonical confirmation, confirmedCandidates
    // or physicalAlternativeEligible. The canonical P14/P19/P20 authorities
    // are preserved: this gate only prevents physically impossible geometry
    // from being acoustically evaluated.
    const physicalCheck = validateCandidateCabinets({
      coordinates: placement.coordinates || [],
      model: selectedSubModel,
      roomDims,
      bottomHeightM: subwooferBottomHeightM,
    });
    if (!physicalCheck.valid) {
      diagnostics.rejected.push({
        stage: "physical-validation",
        placementId: placement.id,
        quantity: placement.quantity,
        coordinates: placement.coordinates,
        reason: physicalCheck.reason,
        violations: physicalCheck.violations,
      });
      continue;
    }

    const batchT0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    let batchResult = null;
    try {
      // For cross-quantity placements, inject candidate-owned source IDs
      // into the finalist sources so the worker's buildStage2Sources
      // preserves them in the transfer.
      // Same quantity: each installed subwoofer is assessed at its own height.
      const installed = (subwooferInstances || []).filter((i) => i?.enabled !== false);
      const batchFinalist = placement.designContext
        ? injectCandidateSourceIds(placement.finalist, placement.designContext)
        : { ...placement.finalist, sources: (placement.finalist?.sources || []).map((source, i) => (
            { ...source, bottomHeightM: source.bottomHeightM ?? installed[i]?.bottomHeightM })) };
      batchResult = await runInWorker(worker, "seating-batch", {
        finalist: batchFinalist,
        roomDims, rspPosition,
        candidates: seatingStates,
        selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM,
        frontOrientation, rearOrientation,
      }, controller.signal);
    } catch (err) {
      diagnostics.rejected.push({ stage: "transfer", placementId: placement.id, quantity: placement.quantity, error: err?.message || "batch transfer failed" });
      continue;
    }
    metrics?.addStage?.("coordinated-transfer-batch", (typeof performance !== "undefined" ? performance.now() : Date.now()) - batchT0);
    if (isStale?.() || isCancelled?.() || controller.signal.aborted) {
      diagnostics.status = isStale?.() ? "stale" : "cancelled";
      diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      return { coordinatedCandidates: [], diagnostics };
    }

    const perOffset = batchResult?.candidates || [];
    for (let oi = 0; oi < perOffset.length; oi++) {
      const entry = perOffset[oi];
      const rawTransfer = entry?.rawTransfer;
      if (rawTransfer && !allowsAutomaticPlacement(rawTransfer.coordinates || rawTransfer.sources, roomDims, placement.quantity)) continue;
      const offsetMm = entry?.offsetMm ?? seatingStates[oi]?.offsetMm;
      const movedSeats = seatingStates[oi]?.seatingPositions || [];
      if (!rawTransfer?.perSourcePerSeatComplexTransfers?.length) {
        diagnostics.rejected.push({ stage: "proxy", placementId: placement.id, quantity: placement.quantity, offsetMm, reason: "no transfer" });
        continue;
      }
      const candidateBaseline = placement.designContext
        ? rawTransfer.sources.map(({ id }) => ({
            sourceId: id, delayMs: 0, gainDb: 0, polarity: 0, phaseControlDeg: 0,
          }))
        : effectiveBaseline;
      const proxy = computeProxyCandidateMetrics(rawTransfer, candidateBaseline);
      combos.push({
        placementId: placement.id,
        placementCoordinates: placement.coordinates,
        placementQuantity: placement.quantity,
        designContext: placement.designContext || null,
        offsetMm,
        seatingPositions: movedSeats,
        rawTransfer,
        candidateBaseline,
        proxyRspRange: proxy.proxyRspRange,
        proxyWorstSeatRange: proxy.proxyWorstSeatRange,
        proxyAllSeatRange: proxy.proxyAllSeatRange,
        proxyBalancedRange: proxy.proxyBalancedRange,
      });
      diagnostics.combosEvaluated++;
    }
  }

  if (combos.length === 0) {
    diagnostics.status = "no_combos";
    diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return { coordinatedCandidates: [], diagnostics };
  }

  // ── 4. Cheap proxy shortlist (balanced range — stands in for P19+P20) ───
  const shortlist = combos
    .filter((c) => Number.isFinite(c.proxyBalancedRange))
    .sort((a, b) => a.proxyBalancedRange - b.proxyBalancedRange)
    .slice(0, COORDINATED_SHORTLIST_SIZE);
  diagnostics.proxyScreened = combos.map((c) => ({
    placementId: c.placementId, quantity: c.placementQuantity, offsetMm: c.offsetMm,
    proxyBalancedRange: c.proxyBalancedRange, proxyRspRange: c.proxyRspRange,
    proxyWorstSeatRange: c.proxyWorstSeatRange,
  }));
  diagnostics.survivors = shortlist.map((c) => ({
    placementId: c.placementId, quantity: c.placementQuantity, offsetMm: c.offsetMm,
    proxyBalancedRange: c.proxyBalancedRange,
  }));

  // ── 5. Electronic retune (phase → delay → gain) + canonical confirm ──────
  // Each survivor is retuned on its OWN raw transfer (its own seating geometry
  // and sub coordinates). Baseline tuning is the SEED only; the retune result
  // is what gets canonically confirmed. For cross-quantity candidates, the
  // retune uses the candidate's own instances, and the confirmation binds
  // tuning and validation to the candidate's own source IDs.
  const coordinatedCandidates = [];
  // Only overlap the next independent retune with the current confirmation.
  // Each phase→delay→gain chain still runs in order on the original worker.
  // Reuse the existing pool, consume in shortlist order and never skip a check.
  const retune = async combo => {
    const subInstances = combo.designContext?.instances || subwooferInstances;
    const retuneCtx = { worker, controller, isStale, metrics, subwooferInstances: subInstances, roomDims };
    try {
      return { tuning: await retuneFullCalibration(retuneCtx, combo.rawTransfer, combo.candidateBaseline) };
    } catch (error) {
      return { error };
    }
  };
  let ahead = null;
  for (let si = 0; si < shortlist.length; si++) {
    if (isCancelled?.() || isStale?.()) {
      diagnostics.status = isStale?.() ? "stale" : "cancelled";
      diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      return { coordinatedCandidates, diagnostics };
    }
    onProgress?.("coordinating", `Coordinated search: confirming ${si + 1}/${shortlist.length}`, si, shortlist.length);
    const combo = shortlist[si];
    const { tuning, error: err } = await (ahead || retune(combo));
    ahead = null;
    if (err) {
      diagnostics.rejected.push({ stage: "retune", placementId: combo.placementId, quantity: combo.placementQuantity, offsetMm: combo.offsetMm, error: err?.message || "retune failed" });
      continue;
    }
    if (isStale?.() || isCancelled?.() || controller.signal.aborted) {
      diagnostics.status = isStale?.() ? "stale" : "cancelled";
      diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      return { coordinatedCandidates, diagnostics };
    }
    if (!tuning) {
      diagnostics.rejected.push({ stage: "retune", placementId: combo.placementId, quantity: combo.placementQuantity, offsetMm: combo.offsetMm, reason: "no tuning improvement" });
      continue;
    }
    const candidateInfo = {
      coordinates: combo.placementCoordinates,
      candidateOrigin: "coordinated",
      designContext: combo.designContext,
    };
    // For cross-quantity candidates, use the candidate's own validation
    // context (its own source IDs and seats).
    const candidateValidationContext = combo.designContext
      ? validationContextForCandidate({ designContext: combo.designContext }, validationContext)
      : validationContext;
    const confirmCtx = {
      worker, confirmationPool: ctx.confirmationPool,
      // Different seats and placement are different transfers, even when
      // their best tuning matches. This ID is diagnostic only.
      transferKey: JSON.stringify(["coordinated", combo.placementQuantity, combo.placementId, combo.offsetMm]),
      controller, isStale, bindConfirmation,
      validationContext: candidateValidationContext, metrics,
      p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis,
    };
    let check = null;
    try {
      const confirm = confirmCombinedCandidate(confirmCtx, combo.rawTransfer, tuning, candidateInfo, "calibration");
      if (ctx.confirmationPool && si + 1 < shortlist.length && !controller.signal.aborted && !isCancelled?.() && !isStale?.()) {
        ahead = retune(shortlist[si + 1]);
      }
      check = await confirm;
    } catch (err) {
      diagnostics.rejected.push({ stage: "confirm", placementId: combo.placementId, quantity: combo.placementQuantity, offsetMm: combo.offsetMm, error: err?.message || "confirmation failed" });
      continue;
    }
    if (isStale?.() || isCancelled?.() || controller.signal.aborted) {
      diagnostics.status = isStale?.() ? "stale" : "cancelled";
      diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      return { coordinatedCandidates, diagnostics };
    }
    if (check?.nonAssessable) {
      diagnostics.rejected.push({ stage: "confirm", placementId: combo.placementId, quantity: combo.placementQuantity, offsetMm: combo.offsetMm, nonAssessable: true, reason: check.reason });
      continue;
    }
    if (!check?.valid) {
      diagnostics.rejected.push({ stage: "confirm", placementId: combo.placementId, quantity: combo.placementQuantity, offsetMm: combo.offsetMm, reason: "validation failed", issues: check?.issues });
      continue;
    }
    const result = check.result;
    // Coordinated placement/seating candidates are PHYSICAL interventions, not
    // standalone calibration candidates. Classifying them as "calibration" let
    // the isolated-delay evidence and the intervention ranker misread a physical
    // alternative as a delay improvement. They carry their own coordinated
    // identity so the ranker and the calibrationResult selector never confuse
    // them with an isolated electronic search.
    result.candidateKind = "coordinated";
    result.candidateId = `coordinated:${combo.placementId}:${combo.offsetMm}`;
    result.candidateOrigin = "coordinated";
    result.isCoordinatedCandidate = true;
    result.isPhysicalAlternative = true;
    result.seatingOffsetMm = combo.offsetMm;
    result.seatingPositions = combo.seatingPositions;
    result.coordinatedPlacementId = combo.placementId;
    result.coordinatedQuantity = combo.placementQuantity;
    result.combinedFrom = { coordinated: true, phaseRetuned: true, delayRetuned: true, gainRetuned: true };
    if (combo.designContext) {
      result.designContext = combo.designContext;
      result.isCrossQuantity = true;
    }
    // Attach the RSP authority so each candidate records the RSP mode,
    // designated seat ID and actual XYZ used for canonical evaluation.
    attachRspAuthority(result, rspAuthority, combo.offsetMm);
    coordinatedCandidates.push(result);
    // ── P0-2: Reproducibility evidence ────────────────────────────────────
    // The exact physical configuration the candidate was confirmed under, so a
    // designer can recreate it: subwoofer model, per-sub XYZ coordinates,
    // height, rotation and orientation; the moved seating positions; the RSP
    // authority; and the candidate-specific tuning. All read from the same
    // confirmed candidate — nothing invented.
    const candidateInstanceSource = combo.designContext?.instances || subwooferInstances || [];
    const activeCandidateInstances = candidateInstanceSource.filter((i) => i?.enabled !== false);
    const subwooferInstancesCompact = (combo.placementCoordinates || []).map((coord, i) => {
      const inst = activeCandidateInstances[i] || {};
      return {
        id: inst.id || null,
        model: inst.model || selectedSubModel || null,
        position: {
          x: Number(coord?.x) || 0,
          y: Number(coord?.y) || 0,
          z: Number(inst.position?.z) || 0,
        },
        bottomHeightM: Number.isFinite(Number(inst.bottomHeightM))
          ? Number(inst.bottomHeightM)
          : mountedBottomHeightM(isFrontWallPosition(coord?.y, inst.model || selectedSubModel), subwooferBottomHeightM, coord),
        rotationDeg: Number(inst.rotationDeg) || 0,
        orientation: inst.orientation ?? null,
      };
    });
    const seatingPositionsCompact = (combo.seatingPositions || []).map((seat) => ({
      id: seat?.id ?? null,
      x: Number(seat?.x ?? seat?.x_m) || 0,
      y: Number(seat?.y ?? seat?.y_m) || 0,
      z: Number(seat?.z ?? seat?.z_m) || 0,
      priority: seat?.priority ?? null,
      rowNumber: seat?.rowNumber ?? null,
      earHeight: Number.isFinite(Number(seat?.earHeight)) ? Number(seat.earHeight) : null,
      platformHeight: Number.isFinite(Number(seat?.platformHeight)) ? Number(seat.platformHeight) : null,
    }));
    diagnostics.confirmed.push({
      candidateId: result.candidateId, placementId: combo.placementId,
      quantity: combo.placementQuantity, offsetMm: combo.offsetMm,
      p19Level: result.achievedP19Level, p19VariationDb: result.achievedP19VariationDb,
      p20Level: result.achievedP20Level, p20VariationDb: result.achievedP20VariationDb,
      p14Db: result.p14AchievedDb, p18Hz: result.achievedP18Hz,
      responseBasis: result.responseBasis ?? null,
      crossover: result.crossover ?? combo.rawTransfer.crossover ?? null,
      crossoverSearched: false,
      tuning: result.appliedTuning ?? tuning,
      receipt: result.canonicalAuthorityReceipt ?? null,
      perSeatP20: (result.perSeatP20 || []).map(({ seatId, isPrimary, level, variationDbRaw, worstFrequencyHz }) => ({
        seatId, isPrimary, level, variationDbRaw, worstFrequencyHz,
      })),
      isCrossQuantity: !!combo.designContext,
      rspAuthority: result.rspAuthority,
      installedQuantity: diagnostics.installedQuantity,
      // Reproducibility: the exact evaluated physical configuration.
      selectedSubModel: selectedSubModel || null,
      subwooferInstances: subwooferInstancesCompact,
      seatingPositions: seatingPositionsCompact,
      frontOrientation: frontOrientation ?? null,
      rearOrientation: rearOrientation ?? null,
    });
  }

  diagnostics.status = coordinatedCandidates.length > 0 ? "completed" : "no_improvement";
  diagnostics.elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
  return { coordinatedCandidates, diagnostics };
}

// ── Helpers ──────────────────────────────────────────────────────────────

/**
 * Inject candidate-owned source IDs into a finalist's sources so
 * buildStage2Sources preserves them in the transfer. This is the identity
 * layer only — positions, orientations and acoustic calculations are
 * unchanged.
 */
function injectCandidateSourceIds(finalist, designContext) {
  if (!designContext?.sourceIds?.length) return finalist;
  const sourceIds = designContext.sourceIds;
  return {
    ...finalist,
    sources: (finalist?.sources || []).map((source, index) => ({
      ...source,
      sourceId: sourceIds[index] || source?.sourceId || null,
      modelKey: source?.modelKey || designContext.selectedSubModel || null,
      bottomHeightM: Number.isFinite(Number(source?.bottomHeightM))
        ? Number(source.bottomHeightM)
        : designContext.instances?.[index]?.bottomHeightM,
    })),
  };
}

// selectDiverseSeatingStates lives in ./coordinatedDiversityPolicy.js
// (import-free, unit-tested).

/**
 * Gather topology-diverse, practical sub placements from BOTH the installed
 * quantity (via existing placement screening) and cross-quantity Stage 1/2
 * finalists (where available). Builds per-quantity buckets of ALL eligible
 * placements first, then delegates the shared cap to the quantity-aware
 * selection policy (coordinatedPlacementSelection.js) so the installed
 * quantity does not exhaust the cap before cross-quantity finalists are
 * considered.
 *
 * Returns {
 *   generated, retained, quantityCoverage, missingQuantities,
 *   availableCounts, eligibleCounts, excludedByCap,
 * }.
 *
 * Diagnostics contract:
 *   availableCounts  — finalists available per quantity (before eligibility/dedup).
 *   eligibleCounts   — placements that passed physical eligibility + dedup.
 *   quantityCoverage — placements RETAINED per quantity (after the cap).
 *   missingQuantities — supported quantities with no available finalists.
 *   excludedByCap    — eligible placements cut by the cap, with reason.
 */
function gatherDiversePlacements({
  subwooferInstances, roomDims, selectedSubModel,
  seatingPositions, rspPosition, subwooferBottomHeightM,
  currentFinalist,
  crossQuantityFinalists = {}, frontOrientation, rearOrientation,
  installedQuantity = null,
  supportedQuantities = [1, 2, 4],
}) {
  const activeInstances = (subwooferInstances || []).filter((i) => i?.enabled !== false);
  const currentPositions = activeInstances.map((p, index) => ({
    x: Number(p.position?.x) || 0,
    y: Number(p.position?.y) || 0,
    sourceId: p.id || null,
    model: p.model || null,
    bottomHeightM: p.bottomHeightM,
    orientation: p.orientation,
  }));
  const groups = activeInstances.map((i) => i?.legacyGroup || null);

  let cabinetDims = { widthM: 0.5, depthM: 0.3, heightM: 0.5 };
  try {
    const meta = getSpeakerModelMeta(selectedSubModel);
    cabinetDims = {
      widthM: Number(meta?.widthM) || 0.5,
      depthM: Number(meta?.depthM) || 0.3,
      heightM: Number(meta?.heightM) || 0.5,
    };
  } catch { /* registry lookup failed — use defaults */ }

  const installedQty = Number.isFinite(Number(installedQuantity))
    ? Number(installedQuantity)
    : activeInstances.length;

  // Per-quantity buckets of eligible placements. Each entry is a descriptor
  // carrying the identity the selection policy needs (quantity, family,
  // coordinates) plus the finalist + designContext the engine consumes later.
  const buckets = {};
  for (const q of supportedQuantities) buckets[q] = [];

  // ── Installed-quantity placements via existing screening ──────────────
  // Collected WITHOUT applying the cap — the cap is applied across all
  // quantities by the selection policy.
  let generated = 0;
  if (installedQty > 0) {
    const phases = automaticPositionPhases(installedQty);
    for (const phase of phases) {
      let phaseResult;
      try {
        phaseResult = runPositionScreenPhase(
          phase, currentPositions, roomDims, cabinetDims,
          seatingPositions, rspPosition, subwooferBottomHeightM, groups,
          { model: selectedSubModel, frontOrientation, rearOrientation },
        );
      } catch {
        continue;
      }
      generated += phaseResult?.funnel?.generated || 0;
      for (const c of phaseResult?.promoted || []) {
        if (!c?.finalist?.sources?.length) continue;
        if (isSamePlacement(c.finalist, currentFinalist, roomDims)) continue;
        const key = coordKey(c.finalist, roomDims);
        const existing = buckets[installedQty].find((p) => p._coordKey === key);
        if (existing) continue;
        buckets[installedQty].push({
          id: c.id,
          phase,
          quantity: installedQty,
          familyId: c.finalist.familyId || phase,
          finalist: { id: c.id, familyId: c.finalist.familyId, sources: c.finalist.sources },
          coordinates: c.coordinates,
          designContext: null,
          _coordKey: key,
        });
      }
    }
  }

  // ── Cross-quantity placements from existing Stage 1/2 finalists ───────
  // Collected WITHOUT applying the cap. Each finalist gets a candidate-owned
  // design context.
  for (const qty of supportedQuantities) {
    if (qty === installedQty) continue;
    const finalists = Array.isArray(crossQuantityFinalists?.[qty])
      ? crossQuantityFinalists[qty]
      : [];
    for (const finalist of finalists) {
      if (!finalist?.sources?.length || !allowsAutomaticPlacement(finalist.coordinates, roomDims, qty)) continue;
      const key = coordKey(finalist, roomDims);
      // Dedup within this bucket and against the installed bucket.
      if (buckets[qty].some((p) => p._coordKey === key)) continue;
      const designContext = buildCandidateDesignContext({
        finalistId: finalist.id,
        quantity: qty,
        coordinates: finalist.coordinates || [],
        selectedSubModel,
        subwooferBottomHeightM,
        seatingPositions,
        rspPosition,
        crossover: null,
        autoAlignEnabled: true,
      });
      buckets[qty].push({
        id: finalist.id,
        phase: "cross-quantity",
        quantity: qty,
        familyId: finalist.familyId || "cross-quantity",
        finalist: { id: finalist.id, familyId: finalist.familyId || "cross-quantity", sources: finalist.sources },
        coordinates: finalist.coordinates || [],
        designContext,
        _coordKey: key,
      });
    }
  }

  // Add cross-quantity finalist count to generated.
  for (const qty of supportedQuantities) {
    if (qty === installedQty) continue;
    generated += (crossQuantityFinalists?.[qty] || []).length;
  }

  // ── Quantity-aware cap across ALL buckets ────────────────────────────
  // The selection policy interleaves one placement per quantity per round,
  // preferring family diversity within each quantity, so the installed
  // quantity is represented but does not occupy every slot.
  const selection = selectQuantityAwarePlacements({
    buckets,
    installedQuantity: installedQty,
    max: COORDINATED_MAX_PLACEMENTS,
    supportedQuantities,
  });

  // Strip the internal _coordKey before returning.
  const retained = selection.retained.map(({ _coordKey, ...rest }) => rest);
  const excludedByCap = selection.excludedByCap.map(({ _coordKey, ...rest }) => rest);

  return {
    generated,
    retained,
    quantityCoverage: selection.quantityCoverage,
    missingQuantities: selection.missingQuantities,
    availableCounts: selection.availableCounts,
    eligibleCounts: selection.eligibleCounts,
    excludedByCap,
  };
}

function coordKey(finalist, roomDims) {
  const W = Number(roomDims?.widthM) || 0;
  const L = Number(roomDims?.lengthM) || 0;
  return (finalist?.sources || []).map((s) =>
    `${(Number(s.xNorm) * W).toFixed(2)},${(Number(s.yNorm) * L).toFixed(2)}`,
  ).join("|");
}