// EvaluatedRecommendationBackgroundRunner.jsx
// ---------------------------------------------------------------------------
// Always-mounted owner of the evaluated 1/2/4-subwoofer recommendation search.
//
// It calls the existing useEvaluatedPlacementRecommendations hook (which opens
// the recommendation gate and drives Stage 1 + Stage 2 for quantities 1, 2 and
// 4 using the current room, fixed RSP and listening-position priorities) and
// publishes the results to a shared store that BassDesignAssistant consumes.
//
// Mounting this runner outside the Subwoofer Design accordion is what makes the
// search run in the background: the accordion can open and close without
// unmounting the runner, so no search starts, cancels or restarts on toggle.
// The runner stays mounted for the lifetime of the Room Designer controls
// panel, and the gate stays open so speculative Stage 1/2 work is permitted
// whenever valid room, seating, RSP and cabinet information exists.
//
// This component renders nothing. It owns no acoustic logic of its own.

import { useEffect, useMemo } from "react";
import { useEvaluatedPlacementRecommendations } from "./useEvaluatedPlacementRecommendations";
import { useActiveProjectId } from "@/components/state/project-session";
import { deriveRspPosition, deriveAmplifierPowerPerSubW } from "./recommendationInputs";
import { publishEvaluatedRecommendations, clearEvaluatedRecommendations } from "./evaluatedRecommendationsStore";
import { usePrimaryLedRecommendation } from "../primaryLed/usePrimaryLedRecommendation";
import { clearPrimaryLed, usePrimaryLedStatus, PRIMARY_LED_STATUS } from "../primaryLed/primaryLedStore";
import { useEngineeringReviewCapture } from "@/components/engineeringReview/useEngineeringReviewCapture";
import { useOptionalSharedBassResults } from "../bassResultsStore";
import { publishBestSubLayoutLiveInputs } from "../best-layout/bestSubLayoutLiveInputs";
import { resolveBestSubLayoutContextId } from "../best-layout/bestSubLayoutContext";

export default function EvaluatedRecommendationBackgroundRunner({
  appState,
  roomDims,
  seatingPositions,
  frontSubsCfg,
  rearSubsCfg,
}) {
  const projectId = useActiveProjectId();
  const versionId = appState?.activeVersionId || null;
  const key = `${projectId || "free"}::${versionId || "free"}`;

  // Stage 1 must search under the room's real modal physics from the moment it
  // starts. That physics is owned by the room-level analysis owner (always
  // mounted); the runner publishes it to the Stage 1 live-input store itself,
  // so the search no longer waits for the Bass Performance graph (which only
  // mounts once a layout exists) to publish it. Otherwise Stage 1 would start
  // under default physics and restart, or fail to restore a saved result, when
  // that graph later appeared.
  const sharedBass = useOptionalSharedBassResults();
  const physicsOptions = sharedBass?.authoritative?.normalizedPhysicsOptions || null;
  const layoutContextId = resolveBestSubLayoutContextId({ projectId, roomDims });
  useEffect(() => {
    if (layoutContextId && physicsOptions) {
      publishBestSubLayoutLiveInputs({ contextId: layoutContextId, physicsOptions });
    }
  }, [layoutContextId, physicsOptions]);

  const rspPosition = useMemo(() => deriveRspPosition(appState, roomDims), [appState, roomDims]);
  const amplifierPowerPerSubW = useMemo(() => deriveAmplifierPowerPerSubW(appState), [appState]);
  const subwooferInstances = appState?.subwooferInstances || [];

  const rec = useEvaluatedPlacementRecommendations({
    roomDims,
    rspPosition,
    seatingPositions,
    frontSubsCfg,
    rearSubsCfg,
    subwooferInstances,
    appState,
    amplifierPowerPerSubW,
  });

  // The commissioned (Primary-led) recommendation: runs the validated selector
  // in the background once this run's Stage 1 refinements are complete. It reads
  // the design and publishes to its own store only. It runs for every designer;
  // Engineering Mode only adds a diagnostic view of the result.
  usePrimaryLedRecommendation({
    recKey: key,
    projectId,
    versionId: versionId || "free",
    appState,
    roomDims,
    rspPosition,
    seatingPositions,
    frontSubsCfg,
    rearSubsCfg,
    subwooferInstances,
    amplifierPowerPerSubW,
    expectedStage1Fingerprint: rec.stage1Fingerprint,
  });

  // Archive each distinct completed assessment for the private Engineering
  // Review. Asynchronous and failure-tolerant: it can never affect the design.
  const primaryLedStatus = usePrimaryLedStatus(key);
  const recommendationSettled = [PRIMARY_LED_STATUS.COMPLETE, PRIMARY_LED_STATUS.UNAVAILABLE, PRIMARY_LED_STATUS.ERROR]
    .includes(primaryLedStatus);
  useEngineeringReviewCapture({ projectId, versionId, rec, roomDims, rspPosition, seatingPositions, recommendationSettled });

  // Publish the latest evaluated options to the shared store. The store no-ops
  // when status, fingerprint and options are unchanged, so consumers do not
  // re-render on every runner tick.
  useEffect(() => {
    publishEvaluatedRecommendations(key, {
      status: rec.status,
      options: rec.options,
      stage2Fingerprint: rec.stage2Fingerprint,
      waitingReason: rec.waitingReason,
      stage1Options: rec.stage1Options,
      stage1Status: rec.stage1Status,
      stage1Fingerprint: rec.stage1Fingerprint,
      stage1CandidateCount: rec.stage1CandidateCount,
      stage1Progress: rec.stage1Progress,
      stage1Previews: rec.stage1Previews,
    });
  }, [key, rec.status, rec.options, rec.stage2Fingerprint, rec.waitingReason,
    rec.stage1Options, rec.stage1Status, rec.stage1Fingerprint,
    rec.stage1CandidateCount, rec.stage1Progress, rec.stage1Previews]);

  // Clear the entry when the project/version changes or the runner unmounts,
  // so a stale set of options is never presented against a new design.
  useEffect(() => () => { clearEvaluatedRecommendations(key); clearPrimaryLed(key); }, [key]);

  return null;
}