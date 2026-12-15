// usePrimaryLedRecommendation.js
// ---------------------------------------------------------------------------
// Background owner of the commissioned (Primary-led) recommendation.
//
// Mounted by the always-mounted EvaluatedRecommendationBackgroundRunner, so the
// validated selector runs in the application's own recommendation workflow, not
// only in the offline replay. It:
//   - starts only when the design settles: the Stage 1 refinement set for the
//     CURRENT geometry is complete, no drag is active and the live inputs can be
//     frozen (primaryLedLiveInputs),
//   - evaluates in a bounded worker pool, never on the interaction thread,
//   - cancels at once on any identity change, drag or unmount, and a cancelled
//     run publishes no verdict,
//   - reads the design and writes nothing to it: the installed layout, the
//     Stage 1/2 caches, the formal RP22 grading and the Room response are not
//     touched.
//
// It runs automatically in normal Designer mode for every designer; Engineering
// Mode does not decide whether it runs, it only adds a diagnostic view of the
// result (PrimaryLedEngineeringPanel). `enabled` defaults to true and exists so a
// caller can still switch the work off (tests, read-only contexts).
//
// A restored saved design retains no Stage 1 refinement set (it is memory-only
// by design), so reopening a design starts no Primary-led work and repeats no
// Stage 1 search: the run begins only once Stage 1 itself next recalculates.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { subscribeStage1, getStage1State } from "@/components/room/bass/stage1/stage1PlacementStore";
import { useIsDragActive } from "@/components/state/userInteractionStore";
import { selectBestSubLayoutPhysics, DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";
import { useBestSubLayoutLiveInputs } from "@/components/room/bass/best-layout/bestSubLayoutLiveInputs";
import { resolveBestSubLayoutContextId } from "@/components/room/bass/best-layout/bestSubLayoutContext";
import { buildPrimaryLedInputs } from "./primaryLedLiveInputs";
import { runPrimaryLedRecommendation, primaryLedRunIdentity } from "./primaryLedRecommendation";
import { createPrimaryLedWorkerPool } from "./primaryLedWorkerPool";
import { publishPrimaryLed, getPrimaryLed, PRIMARY_LED_STATUS as STATUS } from "./primaryLedStore";

/** Quiet period after the inputs settle before any worker is started. */
export const PRIMARY_LED_START_DELAY_MS = 1500;

const RESULT_FIELD = Object.freeze({ 1: "one_sub_result", 2: "two_sub_result", 3: "three_sub_result", 4: "four_sub_result" });

export function usePrimaryLedRecommendation({
  enabled = true, recKey, projectId, versionId, appState, roomDims, rspPosition, seatingPositions,
  frontSubsCfg, rearSubsCfg, subwooferInstances, amplifierPowerPerSubW, expectedStage1Fingerprint,
}) {
  const stage1 = useSyncExternalStore(
    subscribeStage1,
    () => getStage1State(projectId, versionId),
    () => getStage1State(projectId, versionId),
  );
  const interacting = useIsDragActive();
  const liveInputs = useBestSubLayoutLiveInputs();
  const contextId = useMemo(() => resolveBestSubLayoutContextId({ projectId, roomDims }), [projectId, roomDims]);
  const physics = selectBestSubLayoutPhysics(liveInputs, contextId) || DEFAULT_BEST_SUB_LAYOUT_PHYSICS;

  // Nothing is derived while a drag is active (or the work is switched off), so the
  // interaction path carries no additional work.
  const built = useMemo(() => (enabled && !interacting ? buildPrimaryLedInputs({
    appState, roomDims, rspPosition, seatingPositions, frontSubsCfg, rearSubsCfg,
    subwooferInstances, amplifierPowerPerSubW, physics,
  }) : null), [enabled, interacting, appState, roomDims, rspPosition, seatingPositions, frontSubsCfg, rearSubsCfg,
    subwooferInstances, amplifierPowerPerSubW, physics]);

  const stage1Current = stage1?.status === "complete" && !!expectedStage1Fingerprint
    && stage1.fingerprint === expectedStage1Fingerprint;
  const quantity = built?.ok ? built.inputs.quantity : null;
  const refined = stage1Current && quantity ? stage1[RESULT_FIELD[quantity]]?.refinedCandidates : null;

  const identity = built?.ok && stage1Current && Array.isArray(refined)
    ? primaryLedRunIdentity(built.inputs, stage1.fingerprint, quantity) : null;

  // Latest values for the run, read at start time without restarting on every render.
  const latest = useRef(null);
  latest.current = { inputs: built?.ok ? built.inputs : null, refined, stage1Fingerprint: stage1?.fingerprint };

  if (window.parent!==window && location.hostname==="preview--sound-proof-cinema-designer.base44.app" && projectId==="6b1eb2c6945f6dcddaaa5d2b" && versionId==="6b1eb2dc8759101cc09e8517") window.__sp11Load=async()=>{
 const {inputs,refined:candidates,stage1Fingerprint}=latest.current;
 if(!identity||!inputs||!candidates||!stage1Current||getPrimaryLed(recKey).status===STATUS.RUNNING)return window.__sp11("comparison-unavailable",!!identity,!!inputs,candidates?.length,getPrimaryLed(recKey).status);
 const testPool=createPrimaryLedWorkerPool();
 window.__sp11("comparison-start",testPool.size,candidates.length);
 let done=0;
 try{await runPrimaryLedRecommendation({inputs,refinedCandidates:candidates,stage1Fingerprint,evaluateLayout:testPool.evaluateLayout,concurrency:testPool.size,isCancelled:()=>false,onProgress:p=>{done=p.done}});window.__sp11("comparison-end",done)}
 catch(e){window.__sp11("comparison-error",e.name)}
 finally{testPool.terminate()}
};

  // Prerequisite / waiting state for the Engineering panel.
  useEffect(() => {
    if (!enabled || interacting) return;
    if (!built?.ok) { publishPrimaryLed(recKey, { status: STATUS.UNAVAILABLE, reason: built?.reason || "inputs-unavailable" }); return; }
    if (!stage1Current) { publishPrimaryLed(recKey, { status: STATUS.WAITING, reason: "stage1-refinements-pending" }); return; }
    if (!Array.isArray(refined)) publishPrimaryLed(recKey, { status: STATUS.UNAVAILABLE, reason: "stage1-refinements-not-retained" });
  }, [enabled, interacting, recKey, built, stage1Current, refined]);

  useEffect(() => {
    if (!enabled || !identity || interacting) return undefined;
    const current = getPrimaryLed(recKey);
    if (current.identity === identity && current.status === STATUS.COMPLETE) return undefined;
    // A verdict computed for a different design is never left standing as current.
    if (current.status === STATUS.COMPLETE) publishPrimaryLed(recKey, { status: STATUS.WAITING, reason: "design-changed" });

    let cancelled = false;
    let pool = null;
    const timer = setTimeout(async () => {
      const { inputs, refined: candidates, stage1Fingerprint } = latest.current;
      if (!inputs || !Array.isArray(candidates)) return;
      globalThis.__sp11?.("placement-start");
  pool = createPrimaryLedWorkerPool();
      publishPrimaryLed(recKey, { status: STATUS.RUNNING, identity, progress: { done: 0, total: 0 } });
      try {
        const result = await runPrimaryLedRecommendation({
          inputs, refinedCandidates: candidates, stage1Fingerprint,
          evaluateLayout: pool.evaluateLayout, concurrency: pool.size,
          isCancelled: () => cancelled,
          onProgress: (progress) => { if (!cancelled) publishPrimaryLed(recKey, { status: STATUS.RUNNING, identity, progress }); },
        });
        if (!cancelled) publishPrimaryLed(recKey, { status: STATUS.COMPLETE, identity, result });
      } catch (error) {
        if (!cancelled) publishPrimaryLed(recKey, { status: STATUS.ERROR, identity, reason: "evaluation-failed" });
      } finally {
        globalThis.__sp11?.("placement-end");
  pool.terminate();
      }
    }, PRIMARY_LED_START_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (pool) pool.terminate();
      const now = getPrimaryLed(recKey);
      if (now.status === STATUS.RUNNING) publishPrimaryLed(recKey, { status: STATUS.WAITING, reason: "restarting" });
    };
  }, [enabled, identity, interacting, recKey]);
}