// BassDesignAssistant.jsx
//
// Bass Design Assistant — progressive Subwoofer Design workflow
//
// Three sequential sections, and nothing else:
//   1. Subwoofer Layout     — choose the arrangement (ADI Stage 1)
//   2. Subwoofer Selection  — products, output target and configuration
//   3. Bass Performance     — the achievable RP22 result, optimised by ADI
//
// ADI optimisation is not a separate workflow, step or control: it runs inside
// Bass Performance through the existing automatic calculation and optimisation
// authorities, and its detail (crossover, delay, gain, phase, polarity, EQ) is
// available on demand beneath the graph.
//
// This is a PRESENTATION and INFORMATION-ARCHITECTURE change only.
// It does NOT change acoustics maths, P14/P18/P19/P20 grading, optimiser
// scoring, subwoofer prediction logic, or canonical result authority.
//
// It consumes existing shared authority only:
//   - useSharedBassResults()           → lifecycle, authority, seating
//   - OptimiseAndCalculate              → automatic calculation and optimisation
//   - Stage1LayoutCards                 → Stage 1 (Subwoofer Layout)
//   - ChooseDesignTarget + SubwooferPanel → Stage 2 (products and objectives)
//   - BassPerformanceStrip, P20SeatStrip, BassResponse → Stage 3 (RP22 + graph)

import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense } from "react";
import { useSharedBassResults } from "@/components/room/bass/bassResultsStore";
import { useSubwooferCompatibilityActions } from "@/components/hooks/useSubwooferCompatibilityActions";
import { INSTANCE_STATUS } from "@/components/utils/subwooferInstanceCompatibility";
import OptimiseAndCalculate from "@/components/room/bass/optimiseWorkflow/OptimiseAndCalculate";
import Stage1LayoutCards from "@/components/room/bass/bda/Stage1LayoutCards";
import { useEvaluatedRecommendations } from "@/components/room/bass/bda/evaluatedRecommendationsStore";
import { useActiveProjectId } from "@/components/state/project-session";
import { deriveRspPosition, deriveAmplifierPowerPerSubW } from "@/components/room/bass/bda/recommendationInputs";
import ChooseDesignTarget from "@/components/room/bass/bda/ChooseDesignTarget";
import ProgressiveSection from "@/components/room/bass/bda/ProgressiveSection";
import BassPerformanceSummary from "@/components/room/bass/bda/BassPerformanceSummary";
import useProgressiveSections from "@/components/room/bass/bda/useProgressiveSections";
import {
  SECTION, SECTION_STATE, resolveSectionStates, describeLayout, describeSelection,
  describeOptimisation, isOptimisationApplied, productsSelected,
} from "@/components/room/bass/bda/progressiveWorkflow";
import ModelsRequiredNotice from "@/components/room/bass/bda/ModelsRequiredNotice";
import { useOptimiserPlanView } from "@/components/room/bass/optimiserPlan/useOptimiserPlanView";
import BassPerformanceStrip from "@/components/room/bass/bda/BassPerformanceStrip";
import P20SeatStrip from "@/components/room/bass/bda/P20SeatStrip";
import RestorePreviousDesignBar from "@/components/room/bass/bda/RestorePreviousDesignBar";
import BassGraphShellSkeleton from "@/components/room/bass/bda/BassGraphShellSkeleton";
import { useCheckpointedCommits } from "@/components/room/bass/bda/bdaCheckpointAuthority";
import { createApplyRecalcSettleState, resolveApplyRecalcSettle } from "@/components/room/bass/bda/applyRecalcSettleAuthority";
import SubwooferPanel from "@/components/room/SubwooferPanel";
import PrimaryLedEngineeringPanel from "@/components/room/bass/primaryLed/PrimaryLedEngineeringPanel";

const BassResponse = React.lazy(() =>
  import("@/components/room/BassResponse").then((m) => ({ default: m.default ?? m.BassResponse }))
);

// The confirmation ticks observe live props without rendering the graph, plan
// and layout cards again. The same three stable observations are required.
function LayoutCalculation({ applySettleRef, applyRecalcPulse, shared, readOnly }) {
  const [applySettleTick, setApplySettleTick] = useState(0);
  useEffect(() => {
    if (readOnly) {
      applySettleRef.current = null;
      return;
    }
    const settleState = applySettleRef.current;
    if (!settleState?.pending) return;
    if (typeof shared?.onCalculate !== "function") return;
    const liveFp = shared?.fingerprint || null;
    const gateReady = !!liveFp
      && !!shared?.canCalculate
      && !shared?.calculationInProgress;
    const { state: next, action } = resolveApplyRecalcSettle(settleState, liveFp, gateReady);
    applySettleRef.current = next;
    if (action === "fire") {
      shared.onCalculate({ layoutSelection: true });
    } else if (action === "observe") {
      // Force one confirmation render so stability can be observed even when
      // the fingerprint stops changing (no shared-context dep would re-trigger).
      setApplySettleTick((t) => t + 1);
    }
    // "wait" relies on shared-context dep changes to re-run; "release" is
    // terminal and never ticks, so the UI never hangs on "Calculating…".
  }, [
    readOnly,
    applyRecalcPulse,
    applySettleTick,
    shared?.onCalculate,
    shared?.canCalculate,
    shared?.calculationInProgress,
    shared?.fingerprint,
  ]);

  return null;
}

export default function BassDesignAssistant({
  panelOpen = true,
  appState,
  frontSubsCfg,
  rearSubsCfg,
  disabled,
  readOnly = false,
  roomDims,
  seatingPositions,
  subWarnings,
  onChangeSpeakerConfig,
}) {
  const compat = useSubwooferCompatibilityActions(appState, frontSubsCfg, rearSubsCfg);
  const shared = useSharedBassResults();

  const subwooferInstances = appState?.subwooferInstances || [];
  const hasSubwoofers = subwooferInstances.some((s) => s?.enabled !== false);
  const hasResults = shared?.hasCurrentResult === true;
  const isCalculating = shared?.calculationInProgress === true;
  const isPlacementPreview = shared?.placementPreviewActive === true;
  // Preview worker live status — used to distinguish active preview work from
  // idle/errored/stale preview states so "Preparing…" only shows while a
  // worker is genuinely calculating.
  const previewLive = shared?.authoritative?.normalizedLive || null;
  const previewWorkerStatus = previewLive?.status || null;
  const previewErrorMessage = previewLive?.errorMessage || null;
  // The Room response is independent of the full assessment (it keeps running
  // while the assessment calculates), so its status is read from the Room
  // response itself, not from the stale-only placement mode. It is only the
  // graph's sole content when no matching calculated result exists
  // (roomPreviewExclusive); beside a current calculated result it is a quiet
  // reference and never raises a preparing or failure message.
  const roomPreviewOnly = shared?.roomPreviewExclusive === true;
  const roomPreviewResult = shared?.roomPreviewResult || null;
  // True only when a preview worker is actively calculating. When the worker is
  // idle, errored, or the result is ready, this is false — the UI shows a
  // terminal/actionable message instead of an indefinite "Preparing…".
  const isPreparingPreview = roomPreviewOnly
    && !roomPreviewResult
    && previewWorkerStatus === "calculating";
  // Terminal preview state — preview is active but the worker is not going to
  // produce a result (error, or idle after fingerprint settled with no result).
  const previewTerminalMessage = roomPreviewOnly
    && !roomPreviewResult
    && previewWorkerStatus !== "calculating"
    ? (previewErrorMessage
      ? `Preview could not be generated — ${previewErrorMessage}`
      : "Preview could not be generated for this layout.")
    : null;
  // Lifecycle state consumed from the sole authority — no independent derivation.
  const bassLifecycleState = shared?.bassLifecycleState || null;

  // Use the SAME scopeId/versionId the BassBackgroundAnalysisOwner uses for
  // restoreStateStore keying — any fallback (activeProjectId || appState?.projectId)
  // can diverge from the owner's resolvedProjectId, causing the shared restore
  // override to never see restoringActive=true.
  const bdaProjectId = shared?.scopeId || null;
  const bdaVersionId = shared?.versionId || null;

  // ── Safe bass design experimentation ────────────────────────────────────
  // Wrap ALL physical Apply paths with checkpoint capture. One shared helper
  // owns this — individual recommendation components do not duplicate it.
  const { checkpointedCommitInstances, checkpointedCommitSeating, captureBeforeSubDrag } = useCheckpointedCommits({
    projectId: bdaProjectId,
    versionId: bdaVersionId,
    appState,
    completedBassAuthority: shared?.completedBassAuthority,
    commitInstances: compat.commitInstances,
    commitSeating: appState?.setSeatingPositions,
  });

  // Wire captureBeforeSubDrag into the b44-bass-drag-start window event so
  // manual sub drag captures the pre-drag design checkpoint under the same
  // scopeId/versionId key used by RestorePreviousDesignBar. This is the
  // single capture point for manual drag — apply actions use the checkpointed
  // commit wrappers above.
  const captureBeforeSubDragRef = useRef(captureBeforeSubDrag);
  captureBeforeSubDragRef.current = captureBeforeSubDrag;
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handler = () => {
      captureBeforeSubDragRef.current?.();
    };
    window.addEventListener("b44-bass-drag-start", handler);
    return () => window.removeEventListener("b44-bass-drag-start", handler);
  }, []);

  // RSP position for the layout advisor — shared derivation so this surface
  // and the always-mounted background runner never diverge.
  const rspPosition = useMemo(() => deriveRspPosition(appState, roomDims), [appState, roomDims]);

  const sourceHeights = useMemo(() => ({
    front: frontSubsCfg?.bottomHeightM,
    rear: rearSubsCfg?.bottomHeightM,
  }), [frontSubsCfg?.bottomHeightM, rearSubsCfg?.bottomHeightM]);

  // Wrap checkpointed commitInstances so applying a validated layout also
  // marks the instance status valid. The pre-apply checkpoint is captured by
  // checkpointedCommitInstances BEFORE the original commit runs, so the
  // existing RestorePreviousDesignBar owns exact Undo. Recommendation cards
  // persist after apply — they are not collapsed here.
  const wrappedCommitInstances = (instances, ...rest) => {
    checkpointedCommitInstances(instances, ...rest);
    // Applying a validated starting layout is also the recovery path for a
    // previously malformed empty-model layout restored from persistence.
    appState?.setSubwooferInstancesStatus?.(INSTANCE_STATUS.VALID);
  };

  // ── Evaluated 1/2/4-subwoofer recommendations ──
  // The Stage 1 + Stage 2 cross-quantity evaluation is owned by an
  // always-mounted background runner (independent of this accordion), so the
  // search runs in the background and is already available when the designer
  // opens the section. This surface only reads the published results.
  const recProjectId = useActiveProjectId();
  const recVersionId = appState?.activeVersionId || null;
  const recKey = `${recProjectId || "free"}::${recVersionId || "free"}`;
  const evaluatedRecommendations = useEvaluatedRecommendations(recKey);

  // ── Authoritative recalculation after an evaluated-card Apply ──
  // The card commits the new arrangement synchronously then calls onApplied.
  // The committed subwoofer instances propagate through the calibration chain
  // (instances → sources → RSP → calibration fingerprint) over several
  // renders, so the live calculation fingerprint is briefly TRANSIENT before it
  // settles on the new arrangement's identity. Firing onCalculate against the
  // transient fingerprint would dispatch a manual request that no longer
  // matches the settled design, so manualRequestMatchesCurrent would flip
  // false and the request would be cancelled, leaving the previous
  // arrangement's result displayed as current.
  //
  // This effect therefore WAITs: it records the pre-apply calculation
  // fingerprint, waits for the live fingerprint to transition away from it
  // (proving the committed arrangement has entered the chain) and then to
  // stabilise across the threshold of consecutive renders, and only then fires
  // exactly one onCalculate against the settled, committed identity. The
  // pending request is retained until the fingerprint settles (or a bounded
  // safety valve releases it cleanly so the UI never hangs on "Calculating…").
  // Existing fingerprint, generation and stale-result cancellation protections
  // are preserved: onCalculate keys its manual request off the current
  // cacheKey, which now genuinely reflects the applied arrangement, so
  // manualRequestMatchesCurrent stays true and the authoritative assessment
  // completes and publishes the achieved P19/P20 for the new design.
  const applySettleRef = useRef(null);
  const [applyRecalcPulse, setApplyRecalcPulse] = useState(0);

  // The Subwoofer Selection section's own anchor, and the signal that the
  // designer has moved on from the layout comparison (which may then fold into
  // its compact summary).
  const subSelectionRef = useRef(null);
  // Working in Subwoofer Selection means the designer has moved on from the
  // layout comparison, which may then fold into its compact summary.
  const [movedOnToken, setMovedOnToken] = useState(0);
  const handleMovedOn = useCallback(() => setMovedOnToken((t) => t + 1), []);
  const handleEvaluatedApplied = useCallback(() => {
    applySettleRef.current = createApplyRecalcSettleState(shared?.fingerprint || null);
    setApplyRecalcPulse((p) => p + 1);
  }, [shared?.fingerprint]);
  // A subwoofer arrangement exists: the design has a layout, so the dependent
  // sections unlock and the live room response becomes available.
  const layoutChosen = hasSubwoofers;
  // Product-specific performance (P14/P18/P19/P20, optimisation) belongs to a
  // complete system: every installed subwoofer must be a selected product.
  const productsReady = productsSelected(subwooferInstances);

  // ── Progressive workflow: Layout → Selection → Performance ──
  // Three sequential sections. ADI optimisation is not a separate step and has
  // no separate control: it runs inside Bass Performance, through the existing
  // automatic calculation and optimisation authorities.
  const sectionStates = useMemo(
    () => resolveSectionStates({ instances: subwooferInstances }),
    [subwooferInstances],
  );
  const sections = useProgressiveSections(sectionStates);
  const layoutSummary = useMemo(() => describeLayout(subwooferInstances), [subwooferInstances]);
  const selectionSummary = useMemo(() => describeSelection(subwooferInstances), [subwooferInstances]);
  // The saved optimisation evidence, read for the one-line statement only. It
  // decides no acoustic value: every level comes from the published result.
  const planView = useOptimiserPlanView({
    projectId: bdaProjectId || recProjectId,
    versionId: bdaVersionId || recVersionId,
    completedBassAuthority: shared?.completedBassAuthority,
    currentDesignFingerprint: shared?.cacheKey || null,
    instances: subwooferInstances,
    seatingPositions,
  });
  const optimisation = describeOptimisation({
    planStatus: planView?.status || null,
    applied: isOptimisationApplied(planView),
    running: isCalculating,
  });
  // Applying a layout folds the layout section and opens Subwoofer Selection.
  const handleLayoutApplied = useCallback(() => {
    handleEvaluatedApplied();
    sections.focusSelection();
  }, [handleEvaluatedApplied, sections.focusSelection]);
  const performanceOpen = sections.open[SECTION.PERFORMANCE];
  // Subwoofer Selection is gated on a layout, but a designer may deliberately
  // configure the subwoofers first: the stated action unlocks it.
  const selectionState = sectionStates[SECTION.SELECTION] === SECTION_STATE.LOCKED && sections.unlockedSelection
    ? SECTION_STATE.ACTIVE
    : sectionStates[SECTION.SELECTION];

  return (
    <div className="rounded-xl border border-[#DCDBD6] bg-white p-4 space-y-3" data-bda-workflow="true">
      <LayoutCalculation {...{ applySettleRef, applyRecalcPulse, shared, readOnly }} />
      {/* ── Header ── */}
      <div>
        <h3
          className="text-[17px] font-bold text-[#1B1A1A] tracking-tight"
          style={{ fontFamily: "Didact Gothic, sans-serif" }}
        >
          Subwoofer Design
        </h3>
        <div className="text-[10px] font-medium uppercase text-[#625143]" style={{ letterSpacing: '0.08em' }}>
          Artcoustic Design Intelligence
        </div>
      </div>

      {readOnly && <p className="text-xs text-[#625143]">Read-only. Saved bass design and results are available to review.</p>}

      {/* ── Safe bass design experimentation: Restore / Keep ── */}
      {layoutChosen && !readOnly && (
        <RestorePreviousDesignBar
          projectId={bdaProjectId}
          versionId={bdaVersionId}
          appState={appState}
          shared={shared}
          commitInstances={checkpointedCommitInstances}
          commitSeating={checkpointedCommitSeating}
          isCalculating={isCalculating}
          isStale={bassLifecycleState === "stale_needs_recalculation"}
          hasFailed={bassLifecycleState === "failed" || bassLifecycleState === "timed_out"}
          hasCurrentResult={hasResults && !isCalculating && !isPlacementPreview
            && shared?.completedBassAuthority?.authoritative === true}
          onUpdateBass={typeof shared?.onCalculate === "function" ? shared.onCalculate : null}
          onRetry={typeof shared?.onRetry === "function" ? shared.onRetry : null}
        />
      )}

      {/* ── 1. Subwoofer Layout ──
          The comparison stays expanded until a valid layout is selected, then
          folds into its compact summary. The always-mounted background runner
          runs Stage 1 for the current room, seating and RSP alone, so this
          section has no product selection: products are chosen in Section 2
          once a layout exists. Apply uses the
          existing quantity-aware, fingerprint-protected authority. */}
      <ProgressiveSection
        number={1}
        title="Subwoofer Layout"
        sectionKey="layout"
        state={sectionStates[SECTION.LAYOUT]}
        summary={layoutSummary || "Choose the best subwoofer positions for this room"}
        open={sections.open[SECTION.LAYOUT]}
        onToggle={() => sections.toggle(SECTION.LAYOUT)}
      >
        <fieldset disabled={readOnly} className="min-w-0">
        <Stage1LayoutCards
          projectId={bdaProjectId || recProjectId}
          versionId={bdaVersionId || recVersionId}
          seatingPositions={seatingPositions}
          rspPosition={rspPosition}
          options={evaluatedRecommendations.stage1Options}
          status={evaluatedRecommendations.stage1Status}
          waitingReason={evaluatedRecommendations.waitingReason}
          roomDims={roomDims}
          subwooferInstances={subwooferInstances}
          frontSubsCfg={frontSubsCfg}
          rearSubsCfg={rearSubsCfg}
          commitInstances={wrappedCommitInstances}
          stage1Fingerprint={evaluatedRecommendations.stage1Fingerprint}
          stage1CandidateCount={evaluatedRecommendations.stage1CandidateCount}
          stage1Progress={evaluatedRecommendations.stage1Progress}
          stage1Previews={evaluatedRecommendations.stage1Previews}
          onLayoutPreview={shared?.authoritative?.warmRoomWorker}
          onApplied={handleLayoutApplied}
          moveOnToken={movedOnToken}
        />
        </fieldset>
      </ProgressiveSection>

      {/* Commissioned (Primary-led) recommendation: Engineering Mode validation
          view only. Read-only; renders nothing for dealers. */}
      <PrimaryLedEngineeringPanel recKey={recKey} />

      {/* ── 2. Subwoofer Selection ──
          Products, output target and configuration. Reuses the existing
          SubwooferPanel (same compatibility actions and canonical instances the
          recommendation and optimiser pipelines read) and the existing
          P14/P18 design targets. Locked until a layout exists — an ADI layout or
          one established manually in the room plan. */}
      <ProgressiveSection
        number={2}
        title="Subwoofer Selection"
        sectionKey="selection"
        state={selectionState}
        summary={selectionSummary}
        lockedHint="Choose a layout above to continue, or configure the subwoofers yourself."
        lockedAction={selectionState === SECTION_STATE.LOCKED && !readOnly ? {
          label: "Configure subwoofers manually",
          onClick: () => sections.unlock(SECTION.SELECTION),
        } : null}
        open={sections.open[SECTION.SELECTION]}
        onToggle={() => sections.toggle(SECTION.SELECTION)}
      >
        <div ref={subSelectionRef} onPointerDownCapture={handleMovedOn} onFocusCapture={handleMovedOn} className="space-y-3">
          <ChooseDesignTarget disabled={disabled} />
          <SubwooferPanel
            appState={appState}
            disabled={disabled}
            frontSubsCfg={frontSubsCfg}
            rearSubsCfg={rearSubsCfg}
            subWarnings={subWarnings}
            noWrapper
            hideCrossover
          />
        </div>
      </ProgressiveSection>

      {/* ── 3. Bass Performance ──
          RP22 results are the primary performance information; the live
          REW-aligned Room Response graph sits directly beneath them as
          supporting acoustic evidence. The graph depends on valid geometry
          alone, so it is available as soon as subwoofer locations exist —
          independently of product selection or a completed RP22 calculation —
          and stays live as the room, seating or subwoofer locations change.
          Specialist controls (optimisation detail, calibration settings,
          crossover and integration) sit beneath the graph, collapsed inside
          their own panels. */}
      <ProgressiveSection
        number={3}
        title="Bass Performance"
        sectionKey="performance"
        state={sectionStates[SECTION.PERFORMANCE]}
        lockedHint="Choose a layout above to see the live room response."
        open={performanceOpen}
        onToggle={() => sections.toggle(SECTION.PERFORMANCE)}
        detail={!performanceOpen && sectionStates[SECTION.PERFORMANCE] !== SECTION_STATE.LOCKED ? (
          <BassPerformanceSummary
            optimisation={optimisation}
            onOpen={() => sections.set({ [SECTION.PERFORMANCE]: true })}
          />
        ) : null}
      >
        {layoutChosen && (
          <div className="space-y-3">
            <Suspense fallback={<BassGraphShellSkeleton />}>
              <div className="rounded-lg border border-[#DCDBD6] bg-white p-3 space-y-2 relative">
                {(isCalculating && hasResults) || isPreparingPreview ? (
                  <div className="absolute top-2 right-2 flex items-center gap-1.5 text-[10px] font-medium text-[#625143] bg-[#F4F1EC] px-2 py-1 rounded-md border border-[#E0DCD5]" style={{ zIndex: 10 }}>
                    <span className="w-1.5 h-1.5 rounded-full bg-[#213428] animate-pulse" />
                    {isPreparingPreview ? "Preparing room-response preview…" : "Analysing updated design…"}
                  </div>
                ) : null}
                {previewTerminalMessage && (
                  <div className="absolute top-2 right-2 flex items-center gap-1.5 text-[10px] font-medium text-[#4A230F] bg-[#F1F0EE] px-2 py-1 rounded-md border border-[#C1B6AD]" style={{ zIndex: 10, maxWidth: 320 }}>
                    {previewTerminalMessage}
                  </div>
                )}
                {/* Authoritative P14/P18/P19/P20 performance result strip.
                    Placement preview subdues ONLY the result indicators. */}
                {productsReady ? (
                  <>
                    <BassPerformanceStrip placementPreviewActive={isPlacementPreview} readOnly={readOnly} />
                    {/* P20 individual seat-consistency results — directly below the
                        strip: the headline and its seat grades are one presentation. */}
                    <P20SeatStrip />
                  </>
                ) : (
                  <ModelsRequiredNotice />
                )}
                {/* The live Room Response graph — visual authority for every
                    RP22 result. Contains the RSP / All Seats / individual
                    response selector, and Graph Options for additional curves
                    and engineering overlays. */}
                {panelOpen && performanceOpen && (shared?.authoritative ? (
                  <BassResponse
                    frontSubsCfg={frontSubsCfg}
                    rearSubsCfg={rearSubsCfg}
                    subWarnings={subWarnings}
                    hideHeader={true}
                    engineeringDetailCollapsed={true}
                    isCalculating={isCalculating}
                    isPreparingPreview={isPreparingPreview}
                    previewTerminalMessage={previewTerminalMessage}
                  />
                ) : (
                  <BassGraphShellSkeleton />
                ))}
              </div>
            </Suspense>

            {/* Optimisation detail, calibration settings, crossover and
                integration: available on demand, beneath the graph. ADI runs
                automatically; this surface reports progress, the achievable
                result and any recovery action. */}
            {productsReady && <OptimiseAndCalculate
              roomDims={roomDims || appState?.roomDims}
              seatingPositions={seatingPositions}
              subwooferInstances={subwooferInstances}
              frontSubsCfg={frontSubsCfg}
              rearSubsCfg={rearSubsCfg}
              commitInstances={checkpointedCommitInstances}
              commitSeating={checkpointedCommitSeating}
              commitSeatingProvenance={appState?.setAppliedSeatingProvenance}
              appliedSeatingProvenance={appState?.appliedSeatingProvenance}
              hasCanonicalInstances={compat.hasCanonicalInstances}
              appState={appState}
              disabled={disabled}
              readOnly={readOnly}
              hasResults={hasResults}
            />}
          </div>
        )}
      </ProgressiveSection>
    </div>
  );
}