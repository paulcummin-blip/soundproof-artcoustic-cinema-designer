// useEvaluatedPlacementRecommendations.js
// ---------------------------------------------------------------------------
// React hook for the Subwoofer Design Starting Layout cards.
//
// It connects the existing 1/2/4-subwoofer Stage 1 + Stage 2 cross-quantity
// recommendation authority to the cards WITHOUT creating a second placement
// interface or another competing guide. While mounted it:
//   • opens the shared recommendation gate so Stage 1/2 speculative work is
//     permitted (the gate is closed when no recommendation UI is mounted),
//   • mints a FRESH request identity for each genuinely new settled
//     evaluation context (geometry + model + P14 + height + orientation +
//     amplifier), so the shared Stage 1/2 hooks reset their captured
//     fingerprint and reschedule automatically after a geometry, model or
//     P14 change — instead of cancelling and idling on a stale captured
//     fingerprint,
//   • drives useStage1PlacementOptimiser + useStage2PlacementOptimiser with
//     recommendationQuantities [1, 2, 4], using the current room, fixed RSP and
//     listening-position priorities,
//   • maps the Stage 2 best-finalist per quantity into the compact option
//     shape the cards render.
//
// It evaluates nothing and changes no bass maths. The options it returns are a
// reformatted view of the Stage 2 canonical evaluation's own evidence.
//
// Stage 1 (geometry discovery) is gated ONLY on valid room dimensions, seating
// and effective RSP — it is product- and P14-independent. Stage 2 (canonical
// evaluation) additionally requires a selected subwoofer model and P14 target.
// Separating the two readiness conditions lets Stage 1 run and retain its
// finalists before a model or target is chosen, so the designer sees discovery
// progress and the candidates are ready the instant the prerequisites are met.
//
// REQUEST IDENTITY: the requestId is derived from the settled evaluation
// identity (geometry fingerprint + model + P14 target + height + orientations +
// amplifier). When any of those inputs changes, the requestId changes, so the
// shared hooks reset their explicitRequestRef and reschedule. Old requests
// cannot publish into newer design identities: the controller cancels the old
// run before scheduling the new one, and the store's ownerRequestId guard
// rejects publishes from a cancelled run. Cached matching results are reused:
// when the identity returns to a previously-evaluated state, the hooks hydrate
// from the persistent cache. Explicit Optimise Bass requests use a DIFFERENT
// requestId (the heavy-action one) and retain their existing cancel-on-stale
// identity behaviour — they do not pass through this hook.
// ---------------------------------------------------------------------------

import { useStage1ResponseRepair } from "./useStage1ResponseRepair";
import { bottomHeightIdentity, installedBottomHeights } from "@/components/utils/subwooferMounting";
import { resolveEffectiveViewableDimsM } from "@/components/models/screen/resolveEffectiveScreen";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useStage1PlacementOptimiser } from "../stage1/useStage1PlacementOptimiser";
import { useStage2PlacementOptimiser } from "../stage2/useStage2PlacementOptimiser";
import {
  setRecommendationGateActive,
  subscribeRecommendationGate,
  isRecommendationGateActive,
} from "@/components/state/recommendationGateStore";
import { selectBestSubLayoutPhysics } from "../best-layout/bestSubLayoutPhysicsSnapshot";
import { useBestSubLayoutLiveInputs } from "../best-layout/bestSubLayoutLiveInputs";
import { resolveBestSubLayoutContextId } from "../best-layout/bestSubLayoutContext";
import { useActiveProjectId } from "@/components/state/project-session";
import { useBassHeavyAction } from "../bassHeavyActionStore";
import { RECOMMENDATION_QUANTITIES, normaliseRecommendationScope } from "../stage1/stage1RecommendationScope";
import { buildAdiShortlist } from "./adiShortlistSelection";
import { resolveP14TargetSelectionState } from "../p14TargetSelectionState";
import { normaliseModelKey } from "@/components/models/speakers/registry";
import { computeStage1Fingerprint } from "../stage1/stage1Fingerprint";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "../best-layout/bestSubLayoutPhysicsSnapshot";
import {
  subscribeStage1,
  getStage1State,
} from "../stage1/stage1PlacementStore";
import { buildStage1Recommendations } from "./stage1RecommendationSelection";
import { usePreliminaryPlacementView } from './usePreliminaryPlacementView';
import { hasNoPrimarySeat } from "@/components/utils/seatPriorityAuthority";
import { useCompletedPrimaryLed } from "../primaryLed/primaryLedStore";
import { applyCommissionedSelection, COMMISSIONED_ADOPTION } from "../primaryLed/commissionedAuthority";
import {
  buildStage1PreviewFromQualification,
  normalisePreviewsForDisplay,
} from "./stage1ResponseRecovery";

import { STAGE1_START_DELAY_MS } from "../stage1/stage1Constants";

// Start delay once the room's real physics is published and the saved-result check
// is done: just long enough for the commit's own store publications to land.
const SETTLED_START_DELAY_MS = 50;

function buildSeatPriorityMap(seatingPositions) {
  const map = new Map();
  (Array.isArray(seatingPositions) ? seatingPositions : []).forEach((seat) => {
    const id = String(seat?.id || `${seat?.x}-${seat?.y}`);
    map.set(id, seat?.priority === "secondary" ? "secondary" : "primary");
  });
  return map;
}

export function deriveEvaluatedInputs({
  roomDims,
  rspPosition,
  seatingPositions,
  frontSubsCfg,
  rearSubsCfg,
  subwooferInstances,
  appState,
  amplifierPowerPerSubW,
}) {
  const selectedSubModel = normaliseModelKey(frontSubsCfg?.model || rearSubsCfg?.model) || null;
  const subwooferBottomHeightM = installedBottomHeights(subwooferInstances);
  const frontOrientation = frontSubsCfg?.orientation ?? null;
  const rearOrientation = rearSubsCfg?.orientation ?? null;
  const currentQuantity = (Array.isArray(subwooferInstances) ? subwooferInstances : [])
    .filter((s) => s?.enabled !== false && s?.model).length;

  const p14Selection = resolveP14TargetSelectionState(appState?.splConfig || null);
  const hasP14Target = !p14Selection.noP14TargetSelected;

  const roomValid = Number(roomDims?.widthM) > 0
    && Number(roomDims?.lengthM) > 0
    && Number(roomDims?.heightM) > 0;
  const rspValid = Number.isFinite(Number(rspPosition?.x)) && Number.isFinite(Number(rspPosition?.y));
  const seatsValid = Array.isArray(seatingPositions) && seatingPositions.length > 0;

  const geometryReady = roomValid && rspValid && seatsValid;
  // The search is built around the Primary seats. Until the designer has chosen
  // them the result would be thrown away the moment they do, so nothing is searched.
  // A saved result for the current design is still restored.
  const hasPrimarySeat = !hasNoPrimarySeat(seatingPositions);
  const hasModel = Boolean(selectedSubModel);
  const hasP14 = hasP14Target;
  // Stage 1 is product- and P14-independent: it only needs valid room geometry,
  // seating and an effective RSP. Stage 2 adds the model and P14 target.
  const canEvaluate = geometryReady && hasModel && hasP14;

  return {
    selectedSubModel,
    subwooferBottomHeightM,
    frontOrientation,
    rearOrientation,
    currentQuantity,
    amplifierPowerPerSubW,
    geometryReady,
    hasPrimarySeat,
    hasModel,
    hasP14,
    canEvaluate,
    p14TargetKey: p14Selection.targetKey || "none",
  };
}

export function useEvaluatedPlacementRecommendations({
  roomDims: projectRoomDims,
  rspPosition,
  seatingPositions,
  frontSubsCfg,
  rearSubsCfg,
  subwooferInstances,
  appState,
  amplifierPowerPerSubW,
}) {
  const projectId = useActiveProjectId();
  const versionId = appState?.activeVersionId || null;
  // The screen width adds behind-screen candidates, exactly as in the Bass Seating Guide.
  const screenWidthM = resolveEffectiveViewableDimsM(appState?.screen).widthM;
  const bottomHeights = installedBottomHeights(subwooferInstances);
  const roomDims = useMemo(() => projectRoomDims && { ...projectRoomDims, screenWidthM, bottomHeights },
    [projectRoomDims, screenWidthM, bottomHeights]);
  const explicitAction = useBassHeavyAction(projectId, versionId);
  const explicitPlacementRunning = ["optimise", "compare"].includes(explicitAction?.action)
    && ["requested", "running"].includes(explicitAction?.status);
  const recGateActive = useSyncExternalStore(
    subscribeRecommendationGate,
    isRecommendationGateActive,
    isRecommendationGateActive,
  );

  useEffect(() => {
    setRecommendationGateActive(true);
    return () => setRecommendationGateActive(false);
  }, []);

  const liveInputs = useBestSubLayoutLiveInputs();
  const contextId = useMemo(
    () => resolveBestSubLayoutContextId({ projectId, roomDims }),
    [projectId, roomDims],
  );
  const physicsOptions = selectBestSubLayoutPhysics(liveInputs, contextId);

  const inputs = useMemo(
    () => deriveEvaluatedInputs({
      roomDims, rspPosition, seatingPositions, frontSubsCfg, rearSubsCfg,
      subwooferInstances, appState, amplifierPowerPerSubW,
    }),
    [roomDims, rspPosition, seatingPositions, frontSubsCfg, rearSubsCfg,
      subwooferInstances, appState, amplifierPowerPerSubW],
  );

  // Geometry fingerprint — the SAME authority Stage 1 uses (computeStage1Fingerprint),
  // so the request identity changes exactly when Stage 1's settled geometry
  // changes. This is the product-independent, P14-independent base identity.
  const geometryFingerprint = useMemo(
    () => computeStage1Fingerprint({
      roomDims,
      rspPosition,
      seatingPositions,
      physicsOptions: physicsOptions || DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
    }),
    [roomDims, rspPosition, seatingPositions, physicsOptions],
  );

  // The Stage 1 fingerprint the current geometry + recommendation scope
  // WOULD produce (the scoped execution identity, e.g. `<base>|rec:1,2,4`).
  // Stage 2 uses this to verify its Stage 1 snapshot matches the current
  // geometry BEFORE capturing a fingerprint or scheduling — so a stale
  // Stage 1 snapshot (left over from a previous geometry under a new
  // request) can never feed Stage 2 and permanently idle it.
  const recScope = normaliseRecommendationScope(RECOMMENDATION_QUANTITIES);
  const expectedStage1Fingerprint = useMemo(() => {
    if (!geometryFingerprint) return null;
    return recScope ? `${geometryFingerprint}|rec:${recScope.join(",")}` : geometryFingerprint;
  }, [geometryFingerprint, recScope]);

  // A fresh request identity is minted for each genuinely new settled
  // evaluation context (geometry + model + P14 target + height + orientation +
  // amplifier). When any input changes, the requestId changes, so the shared
  // Stage 1/2 hooks reset their explicitRequestRef and reschedule automatically
  // — instead of cancelling and idling on a stale captured fingerprint. Old
  // requests cannot publish into newer design identities because the
  // controller cancels the old run before scheduling the new one.
  const requestId = useMemo(() => {
    if (!geometryFingerprint || !inputs.geometryReady) return null;
    const parts = [
      geometryFingerprint,
      `m:${inputs.selectedSubModel || 'none'}`,
      `p14:${inputs.p14TargetKey}`,
      `h:${bottomHeightIdentity(inputs.subwooferBottomHeightM)}`,
      `fo:${inputs.frontOrientation || ''}`,
      `ro:${inputs.rearOrientation || ''}`,
      `a:${inputs.amplifierPowerPerSubW || ''}`,
    ];
    return `bda-rec:${parts.join('::')}`;
  }, [geometryFingerprint, inputs.geometryReady, inputs.selectedSubModel,
      inputs.p14TargetKey, inputs.subwooferBottomHeightM, inputs.frontOrientation,
      inputs.rearOrientation, inputs.amplifierPowerPerSubW]);

  // Stage 1 is geometry-only: it starts as soon as room, seating and RSP are
  // valid — it does NOT require a subwoofer model or P14 target. Stage 2
  // requires the model and P14 target in addition to geometry.
  const stage1Enabled = recGateActive && !explicitPlacementRunning && inputs.geometryReady && inputs.hasPrimarySeat;
  const stage2Enabled = recGateActive && !explicitPlacementRunning && inputs.canEvaluate;

  // Pass the SAME requestId to both hooks. When geometry changes, both reset
  // and stage2 waits for stage1 (stage1UpdatingForThisRequest matches because
  // the requestId is shared). When only model/P14 changes, stage1's requestId
  // also changes but stage1's fingerprint is unchanged, so stage1 skips
  // (already complete) while stage2 resets and reschedules.
  const stage1 = useStage1PlacementOptimiser({
    projectId,
    versionId,
    roomDims,
    rspPosition,
    seatingPositions,
    physicsOptions,
    enabled: stage1Enabled,
    deferCachedPublication: explicitPlacementRunning,
    requestId: stage1Enabled ? requestId : null,
    recommendationQuantities: RECOMMENDATION_QUANTITIES,
    // The room's real physics is published: the inputs are settled, so no extra
    // wait is needed once the saved result has been checked. While the search would
    // still run under default physics, the usual short settle applies. The
    // interaction quiet period (userInteractionStore) is unchanged.
    startDelayMs: physicsOptions === DEFAULT_BEST_SUB_LAYOUT_PHYSICS ? STAGE1_START_DELAY_MS : SETTLED_START_DELAY_MS,
  });

  const stage2Result = useStage2PlacementOptimiser({
    projectId,
    versionId,
    roomDims,
    rspPosition,
    seatingPositions,
    selectedSubModel: inputs.selectedSubModel,
    amplifierPowerPerSubW: inputs.amplifierPowerPerSubW,
    splConfig: appState?.splConfig || null,
    currentQuantity: inputs.currentQuantity,
    subwooferBottomHeightM: inputs.subwooferBottomHeightM,
    frontOrientation: inputs.frontOrientation,
    rearOrientation: inputs.rearOrientation,
    enabled: stage2Enabled && !stage1.evidenceUnavailable,
    deferCachedPublication: explicitPlacementRunning,
    requestId: stage2Enabled ? requestId : null,
    recommendationQuantities: RECOMMENDATION_QUANTITIES,
    expectedStage1Fingerprint: stage2Enabled ? expectedStage1Fingerprint : null,
  });

  // stage2Result is the store state + computedFingerprint (the EXPECTED
  // fingerprint from current inputs). The stored `fingerprint` is the run's
  // fingerprint; `computedFingerprint` is what the current inputs WOULD
  // produce. They differ when the design has changed but Stage 2 has not
  // re-evaluated — and that difference is what the Apply authority checks.
  const stage2State = stage2Result;

  const stage1State = useSyncExternalStore(
    subscribeStage1,
    () => getStage1State(projectId, versionId),
    () => getStage1State(projectId, versionId),
  );

  const seatPriorityMap = useMemo(
    () => buildSeatPriorityMap(seatingPositions),
    [seatingPositions],
  );

  const options = useMemo(
    () => buildAdiShortlist(stage2State, seatPriorityMap, {
      roomDims,
      selectedSubModel: inputs.selectedSubModel,
      subwooferBottomHeightM: inputs.subwooferBottomHeightM,
    }),
    [stage2State, seatPriorityMap, roomDims, inputs.selectedSubModel, inputs.subwooferBottomHeightM],
  );

  // Stage 1 evidence matches when the store holds a COMPLETED result whose
  // fingerprint equals the Stage 1 fingerprint the current geometry + scope
  // would produce. A "complete" store status alone is NOT sufficient: after a
  // geometry change the store briefly retains the previous geometry's
  // completed snapshot, and treating that as "matched" would let Stage 2
  // capture a stale fingerprint and then idle permanently when the matching
  // Stage 1 result arrives. When evidence does NOT match, discovery is
  // running or about to restart — the UI must show "discovering", never
  // "evaluating".
  const stage1EvidenceMatches = !!expectedStage1Fingerprint
    && !stage1.evidenceUnavailable
    && stage1State?.status === "complete"
    && stage1State?.fingerprint === expectedStage1Fingerprint;

  // ── Stage 1 model-independent recommendations ──────────────────────
  // Built directly from the Stage 1 placement store, independent of Stage 2
  // (product capability). These appear as soon as Stage 1 discovery is
  // complete, regardless of whether a subwoofer model, P14 target or
  // Stage 2 evaluation exists.
  // The validated Primary-led (commissioned) selection is the dealer-facing
  // recommendation for the quantity it assessed, once it is complete and current.
  // It only chooses which finalist is pinned; the card still reads that
  // finalist's own keyed Stage 1 evidence. Until it completes (or for a restored
  // design) the saved Stage 1 recommendation stands. Same key as the runner.
  const commissioned = useCompletedPrimaryLed(`${projectId || "free"}::${versionId || "free"}`);
  const placementView = usePreliminaryPlacementView(stage1EvidenceMatches ? stage1State : null, {
    roomDims, rspPosition, seatingPositions, physicsOptions: physicsOptions || DEFAULT_BEST_SUB_LAYOUT_PHYSICS,
  });
  const stage1Options = useMemo(() => {
    if (!stage1EvidenceMatches) return [];
    const { state, adoption } = applyCommissionedSelection(placementView, commissioned, seatingPositions);
    const commissionedQuantity = [COMMISSIONED_ADOPTION.ADOPTED, COMMISSIONED_ADOPTION.AGREES].includes(adoption.status)
      ? adoption.quantity : null;
    return buildStage1Recommendations(state, { roomDims, seatingPositions, commissionedQuantity });
  }, [stage1EvidenceMatches, placementView, commissioned, roomDims, seatingPositions]);

  const stage1CandidateCount = useMemo(() => {
    if (!stage1EvidenceMatches) return 0;
    const buckets = [stage1State?.one_sub_result, stage1State?.two_sub_result, stage1State?.four_sub_result];
    // Unique PHYSICAL arrangements evaluated. A saved result from before this count
    // existed cannot be restated accurately, so the line is withheld for it rather
    // than showing a figure that includes duplicate arrangements.
    const assessed = buckets.filter(Boolean);
    if (assessed.some((r) => !Number.isFinite(Number(r.uniqueArrangementCount)))) return 0;
    return assessed.reduce((sum, r) => sum + Number(r.uniqueArrangementCount), 0);
  }, [stage1EvidenceMatches, stage1State]);

  const stage1Status = (() => {
    if (!inputs.geometryReady) return "waiting";
    if (stage1.evidenceUnavailable) return "unavailable";
    if (stage1State?.status === "error") return "error";
    if (!stage1EvidenceMatches) return inputs.hasPrimarySeat ? "discovering" : "awaiting-primary";
    return stage1Options.length === 3 && stage1Options.every(option => option?.ready) ? "complete" : "incomplete";
  })();

  // Live count of arrangements genuinely evaluated by the search now running for
  // the CURRENT inputs. Null whenever the search is not running for them.
  const stage1Progress = !stage1EvidenceMatches
    && stage1State?.status === "updating"
    && stage1State?.fingerprint === expectedStage1Fingerprint
    ? stage1State.searchProgress || null
    : null;

  // ── Stage 1 preview curves (from refined response evidence) ───────
  // The 32 PPO refinement pass already stored the refined response evidence
  // on each finalist. The preview graph and the displayed metrics therefore
  // describe the SAME response. No engine call and no recomputation when the
  // designer changes product selection, P14 target, zoom or workspace
  // settings — the evidence is read directly from the recommendation option.
  const context = { roomDims, rspPosition, seatingPositions,
    physicsOptions: physicsOptions || DEFAULT_BEST_SUB_LAYOUT_PHYSICS };
  const one = useStage1ResponseRepair(stage1Options[0], projectId, versionId, context);
  const two = useStage1ResponseRepair(stage1Options[1], projectId, versionId, context);
  const four = useStage1ResponseRepair(stage1Options[2], projectId, versionId, context);
  const stage1Previews = useMemo(() => {
    // The graph shows the finalist's qualified 20–120 Hz evidence (no fallback
    // to the 20–80 Hz screening curves).
    const raw = stage1Options.map(option => buildStage1PreviewFromQualification(option));
    return { comparisonContext: context, ...normalisePreviewsForDisplay(raw), repairs: { 1: one, 2: two, 4: four } };
  }, [stage1Options, seatingPositions, one, two, four, roomDims, rspPosition, physicsOptions]);

  // Stage 2 evidence matches only when the store holds a COMPLETED result
  // whose fingerprint equals the fingerprint the current inputs would
  // produce. When the subwoofer model or P14 target changes but Stage 2
  // has not re-evaluated, the stored fingerprint is stale and the previous
  // recommendations must NOT be displayed as current — the cards show the
  // evaluating state until the matching result arrives.
  const currentEvaluationFingerprint = stage2Result?.computedFingerprint || null;
  const stage2EvidenceMatches = stage2State?.status === "complete"
    && !!currentEvaluationFingerprint
    && stage2State?.fingerprint === currentEvaluationFingerprint;

  const status = (() => {
    if (!inputs.geometryReady) return "waiting";
    // Stage 1 error is a terminal state — surface it, don't mask as discovery.
    if (stage1State?.status === "error") return "error";
    // Stage 1 must hold matching evidence before Stage 2 can evaluate. While
    // Stage 1 is updating, idle, stale, cancelled, OR complete-but-stale-
    // fingerprint, discovery is running or about to restart.
    if (!stage1EvidenceMatches) return "discovering";
    // Stage 1 has matching evidence — Stage 2 needs model + P14 target.
    if (!inputs.canEvaluate) return "awaiting-prerequisites";
    if (stage2State?.evidenceUnavailable) return "unavailable";
    if (stage2State?.status === "error") return "error";
    // Only a COMPLETED Stage 2 result whose fingerprint matches the current
    // expected fingerprint is displayed as current. A stale complete result
    // (model or P14 changed but Stage 2 has not re-evaluated) is treated as
    // evaluating so the previous recommendations are never shown as current.
    if (stage2EvidenceMatches) return "complete";
    // Stage 2 is complete-but-stale, updating, or about to reschedule.
    // Show "evaluating" so the previous recommendations are not displayed
    // as current while the new evaluation is in flight.
    return "evaluating";
  })();

  const waitingReason = (() => {
    if (stage1.evidenceUnavailable) return "Saved placement evidence could not be verified.";
    if (status === "unavailable") return "Saved Stage 2 evidence could not be verified.";
    if (status !== "awaiting-prerequisites") return null;
    if (!inputs.hasModel && !inputs.hasP14) return "Select a subwoofer model and design target to evaluate layouts.";
    if (!inputs.hasModel) return "Select a subwoofer model to evaluate layouts.";
    if (!inputs.hasP14) return "Select a design target to evaluate layouts.";
    return null;
  })();

  const isCurrent = stage2EvidenceMatches;

  return {
    options,
    status,
    isCurrent,
    stage2Fingerprint: currentEvaluationFingerprint,
    waitingReason,
    stage1Options,
    stage1Status,
    stage1Fingerprint: expectedStage1Fingerprint,
    stage1CandidateCount,
    stage1Progress,
    stage1Previews,
    // What Engineering Review needs of the formal Stage 2 result: present only
    // while that result is complete and current. Read by reference, never recalculated.
    stage2Review: stage2EvidenceMatches
      ? {
        state: stage2State,
        model: inputs.selectedSubModel,
        p14TargetKey: inputs.p14TargetKey,
        amplifierPowerPerSubW: inputs.amplifierPowerPerSubW,
      }
      : null,
  };
}