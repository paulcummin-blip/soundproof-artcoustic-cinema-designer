import { mirrorPairs, linkedSettings } from "../improveBassV2/electronicSymmetry";
import { PERSISTENCE_OUTCOME as OUTCOME, isEditingUnavailable } from "../persistenceOutcome.js";
import { getSaveMode } from "@/components/state/sharedProjectSave.js";
import { completedPlanFailure } from "../optimiserPlan/completedPlanSave.js";
import { isPlanPersistenceFailure, planPersistenceTitle, OPTIMISER_FAILURE_STATUS } from "../optimiserPlan/optimiserPlanConstants.js";
import {reportClientFailure} from "@/components/systemHealth/clientExperienceMonitor";
import { adiIntegrationNeedsReview } from "../bassAssessmentBasis";
import { confirmInstalledIntegration } from "./confirmInstalledIntegration";
import { evaluateCurrentIntegration } from "./evaluateCurrentIntegration";
// OptimiseAndCalculate.jsx
// Unified Optimise & Calculate workflow component.
//
// Replaces the separate "Calculate Parameter Results" + "Improve Bass Response"
// buttons with a single "OPTIMISE & CALCULATE" button that internally:
//   1. Runs the initial authoritative bass calculation (hidden)
//   2. Runs the V2 bass optimisation (phase, delay, gain, placement, seating)
//   3. Auto-applies calibration improvements (phase, delay, gain, global bass trim)
//   4. Recalculates using the optimised system
//   5. Publishes the final authoritative RP22 results
//
// The user sees a simple progress display. After completion, a single ADI
// Recommendation presents one coherent engineering action with an Apply button.
//
// The existing engineering workflow (Calculate + Improve Bass Response V2) is
// retained behind an Advanced Diagnostics toggle.

import { flushSync, unstable_batchedUpdates } from "react-dom";
import { clone, stable, electronicContextFromUi, physicalContext, prepareElectronicCandidate, settingsEqual,
  changedSettings, resultLevels, comparisonReceipt, executeElectronicTransaction } from "./electronicApplication.js";
import { withElectronicPersistence } from "./electronicPersistence.js";
import { resolveCalibrationAutoApply } from "./adiCalibrationAutoApplyAuthority.js";
import { validateCandidateForRun, canonicalLevel } from "../improveBassV2/confirmedCandidateValidity.js";
import { comparisonResultsMatch, recommendationResultMatches, recommendationSettingsMatch } from "./crossoverApplicationVerification.js";
import { authoritativeElectronicsMatchLive } from "./authoritativeElectronicsMatch.js";
import { extractAuthorityForComparison } from "../improveBassV2/currentAuthorityComparison.js";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { resolveCrossoverReceiptState } from "./crossoverReceiptState.js";
import { useOptimiserPlanAuthority } from "../optimiserPlan/optimiserPlanStore.js";
import { useLatestOptimiserRun } from "../optimiserPlan/optimiserRunAuthority.js";
import { useSyncExternalStore } from "react";
import { Sparkles, AlertCircle, Info, Loader2 } from "lucide-react";
import { useSharedBassResults } from "../bassResultsStore";
import { capturePublicationTrace } from "../publicationTraceStore";
import { useActiveProjectId } from "@/components/state/project-session";
import { getStage2State, subscribeStage2 } from "../stage2/stage2PlacementStore";
import { getImproveBassV2State, useImproveBassV2State, requestCancel, resetImproveBassV2 } from "../improveBassV2/improveBassV2Store";
import { cancelBassHeavyAction, useBassHeavyAction } from "../bassHeavyActionStore";
import { buildStageDisplay } from "../improveBassV2/improveBassV2StageMapping";
import {
  useOptimiseWorkflowState,
  getOptimiseWorkflowState,
  startWorkflow,
  setOptimising,
  setApplying,
  setRecalculating,
  setPublishing,
  setComplete,
  setWorkflowError,
  setCancelled,
  resetWorkflow,
  setRecoveryComplete,
  appendRecoveryFailure,
} from "./optimiseWorkflowStore";
import {
  runOptimisation,
  buildAutoApplySummary,
  hasPhysicalRecommendations,
} from "./optimiseWorkflowOrchestrator";
import { resolveCalibrationApplicationPlan } from "./adiCalibrationCandidateSelection.js";
import { applyCalibrationTuning } from "../improveBassV2/improveBassV2ApplyCalibration.js";
import { publishRecommendation } from "@/components/recommendationEngine";
import { DEFAULT_SUB_AMPLIFIER_POWER_PER_SUB_W } from "@/components/utils/subwooferCapability";
import { buildAuthoritativeRspPosition } from "../authoritativeRspPosition";

import CrossoverRecommendation from "./CrossoverRecommendation";
import useRunOptimisationPlan from "./useRunOptimisationPlan";
import { BASS_LIFECYCLE_STATE, BASS_LIFECYCLE_COPY, canCancelBassCalculation } from "../bassCalculationLifecycle";
import AdiOptimiserProgress from "./AdiOptimiserProgress.jsx";
import {
  computeAppliedCalibrationBasisFingerprint,
} from "../appliedCalibrationAuthority/appliedCalibrationAuthority.js";
import {
  getAppliedCalibrationAuthority,
} from "../appliedCalibrationAuthority/appliedCalibrationAuthorityStore.js";
import {
  createRecommendation,
  RECOMMENDATION_INTENT,
} from "../recommendationAuthority/recommendationAuthority.js";
import {
  setRecommendation,
} from "../recommendationAuthority/recommendationAuthorityStore.js";
import {
  acceptRecommendation,
} from "../recommendationAuthority/acceptTransition.js";
import { runEngineeringDecisionModel } from "@/components/adi";
import { buildAdiBassEvidence } from "@/components/adi/adiBassEvidenceBuilder";
import { buildOptimiserPlan } from "@/components/room/bass/optimiserPlan/buildOptimiserPlan.js";
import { buildOptimiserResultForSave } from "@/components/room/bass/optimiserPlan/optimiserPlanSave.js";
import { buildOptimiserRunEvidence } from "@/components/room/bass/optimiserPlan/buildOptimiserRunEvidence.js";
import { resolveCanonicalTerminalOutcome } from "@/components/room/bass/optimiserPlan/resolveCanonicalTerminalOutcome.js";
import {
  getOptimiserPlanAuthority,
  setOptimiserPlanAuthority,
} from "@/components/room/bass/optimiserPlan/optimiserPlanStore.js";
// ONE shared run-identity authority for BOTH entry routes (Run ADI Again and
// Re-test Bass Optimisation). The Re-test route (runCalibrationAutoApply →
// handleStart) must mint the same run identity the Run ADI Again route mints
// (useRunOptimisationPlan → beginOptimiserRun), so every saved plan/evidence,
// save acknowledgement and run history row carries a non-null runId regardless
// of entry button, winner or terminal outcome.
import { beginOptimiserRun, getLatestOptimiserRun } from "@/components/room/bass/optimiserPlan/optimiserRunAuthority.js";
import { persistOptimiserRunHistory } from "@/components/room/bass/optimiserPlan/optimiserRunHistory.js";
import {
  RUN_TIMING,
  beginRunTimings,
  buildPersistedRunTimings,
  getRunTimings,
  recordRunTiming,
  runTimingAt,
} from "@/components/room/bass/optimiserPlan/optimiserRunTimings.js";
import { summariseElectronicStageBreakdown } from "@/components/room/bass/electronicSafety/electronicTimingLedger.js";
import { OPTIMISER_LEVER, OPTIMISER_PLAN_STATUS } from "@/components/room/bass/optimiserPlan/optimiserPlanConstants.js";
import { waitForOptimiserPlanSave, readPublishedOptimiserPlan } from "@/components/room/bass/optimiserPlan/optimiserPlanPersistence.js";
import { retainedAssessment } from "../optimiserPlan/retainedAssessment.js";
import { stampCompletion, deriveNoChangeReceipt, canRetainApplicableResult, verifiedElectronicChanges } from "@/components/room/bass/optimiserPlan/adiCompletion.js";
import { resolveOptimisationPlanRunBlock } from "@/components/room/bass/optimiserPlan/resolveAdiOptimiserJourney.js";
import { resolveP14TargetSelectionState } from "../p14TargetSelectionState";
import { hasCurrentUnassessedResponse } from "../bassAuthorityState";
import { BASELINE_PARITY_COPY } from "../optimiserPlan/optimiserBaselineAuthority";
import { canReuseCurrentBaselineForOptimiser } from "./retestPreflightAuthority.js";
import {
  automaticSearchSuperseded, buildAutomaticElectronicKey, decideAutomaticElectronicRun, claimAutomaticElectronicRun, completeAutomaticElectronicRun, completeAppliedAutomaticRun,
  releaseAutomaticElectronicRun, holdAutomaticElectronicRunForEditing, declineAutomaticElectronicRuns, reserveVerifiedRetryTuning,
  getAutomaticElectronicRunRecord, AUTOMATIC_ELECTRONIC_MAX_ATTEMPTS,
} from "./automaticElectronicOptimisation.js";
import { useEngineeringMode } from "@/components/state/useEngineeringMode";
import { assessmentFailureStatus, previousResultOnly } from "./assessmentFailureStatus.js";
import { electronicRecoveryNeeded, isExpectedOptimiserStop, EXPECTED_OPTIMISER_STOP, RETRY_ASSESSMENT_LABEL } from "../automaticAssessmentStatus.js";
import AdiAssessmentRetryLink from "./AdiAssessmentRetryLink.jsx";
import { useUserQuiet } from "@/components/state/useUserQuiet.js";
import { useIsDragActive } from "@/components/state/userInteractionStore.js";
import { useOptimiserPlanView } from "../optimiserPlan/useOptimiserPlanView.js";
import AdiOptimiserResults from "./AdiOptimiserResults.jsx";
import { useLeverApplyActions } from "./useLeverApplyActions.js";
import { mergeAppliedLeverRecords } from "../optimiserPlan/optimiserApplyProvenance.js";
import { buildElectronicApplyDecision } from "./electronicApplyDecision.js";
import { attemptRecoveryRetry, isPreviousDesignPlan, resolveRecoveryFailurePhase } from "./recoveryRetry.js";
import { verifyRecalculationScheduling } from "./verifyRecalculationScheduling.js";
import { buildVerificationFailureDiagnostics } from "./verificationFailureDiagnostics.js";

const SLEEP_MS = 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hasPublishedCurrentDesign = (shared) =>
  shared?.completedBassAuthority?.authorityStatus === "AUTHORITATIVE"
  && shared?.completedBassAuthority?.contract?.job?.resultFingerprint === shared?.cacheKey;

// A preserved old contract is not completion. If the foreground job has ended
// without publishing the current fingerprint, fail rather than wait forever.
async function waitForCurrentPublication(sharedRef, phaseRef) {
  let noActiveJobSince = null;
  while (true) {
    await sleep(SLEEP_MS);
    const current = sharedRef.current;
    if (!current?.calculationInProgress && hasPublishedCurrentDesign(current)) return true;
    if (phaseRef.current === "cancelled") return false;
    if (!current?.calculationInProgress) {
      if (["error", "timeout", "rejected"].includes(current?.calculationOutcome)) {
        throw new Error(current?.terminalMessage || "Bass calculation ended without publishing a result.");
      }
      noActiveJobSince ??= Date.now();
      if (Date.now() - noActiveJobSince > 30000) {
        const contract = current?.contract;
        capturePublicationTrace({
          effectPhase: "publication-wait-expired",
          firstGuard: "no active calculation and no current publication after 30s",
          cacheKey: current?.cacheKey,
          manualRequestFingerprint: null,
          lifecycleStatus: current?.lifecycle?.status,
          lifecycleResultFingerprint: current?.lifecycle?.resultFingerprint,
          lifecycleCurrentJobFingerprint: current?.lifecycle?.currentJobFingerprint,
          workerStatus: current?.lifecycle?.workerStatus,
          activeJobId: current?.lifecycle?.activeJobId,
          calculationInProgress: current?.calculationInProgress,
          calculationOutcome: current?.calculationOutcome,
          lastTerminalOutcome: current?.terminalMessage,
          contractJobStatus: contract?.job?.status,
          contractJobResultFingerprint: contract?.job?.resultFingerprint,
          contractJobCurrentJobFingerprint: contract?.job?.currentJobFingerprint,
          contractJobMetricSchemaVersion: contract?.job?.metricSchemaVersion,
          contractVersion: contract?.version,
          contractMetricSchemaVersion: contract?.metricSchemaVersion,
          hasSelectedCandidate: !!contract?.selectedCandidate,
          hasSelectedCandidateId: !!contract?.selectedCandidateId,
          hasP14Parameter: !!contract?.productAnalysis?.parameters?.p14,
          hasP18Parameter: !!contract?.productAnalysis?.parameters?.p18,
          p19Status: contract?.productAnalysis?.parameters?.p19?.status,
          p20Status: contract?.productAnalysis?.parameters?.p20?.status,
          authorityStatus: current?.completedBassAuthority?.authorityStatus,
          completedResultFingerprint: current?.completedBassAuthority?.contract?.job?.resultFingerprint,
          publishRan: false,
          syncRan: false,
        });
        throw new Error("Bass calculation ended without publishing the current design. Retry the update.");
      }
    } else {
      noActiveJobSince = null;
    }
  }
}

// Confirmed values are absolute effective tuning, including baseline alignment.
// Reuse the existing calibration boundary so the normal engine does not add
// automatic alignment a second time. Accept Transition owns the authority write.
function applyRecommendationToInstances(instances, values) {
  if (!Array.isArray(instances) || !Array.isArray(values)) return instances;
  return applyCalibrationTuning(instances, values.map((value) => ({
    ...value,
    sourceId: value.id,
  })));
}

export default function OptimiseAndCalculate({
  roomDims,
  seatingPositions,
  subwooferInstances,
  frontSubsCfg,
  rearSubsCfg,
  commitInstances,
  commitSeating,
  commitSeatingProvenance,
  appliedSeatingProvenance,
  hasCanonicalInstances,
  appState,
  amplifierPowerPerSubW,
  disabled,
  readOnly = false,
  hasResults = false,
  registerRecalculate = null,
}) {
  const projectId = useActiveProjectId();
  const versionId = appState?.activeVersionId || null;
  const shared = useSharedBassResults();
  const workflowState = useOptimiseWorkflowState(projectId, versionId);
  const v2State = useImproveBassV2State(projectId, versionId);
  const stage2Updating = useSyncExternalStore(
    subscribeStage2,
    () => getStage2State(projectId, versionId).status === "updating",
    () => false,
  );
  const heavyAction = useBassHeavyAction(projectId, versionId);

  const runningRef = useRef(false);
  const phaseRef = useRef("idle"); // tracks which phase we're in to avoid double-trigger
  // Records the phase of the last post-completion error so the targeted Retry
  // handler can retry only the calculation/publication for post-apply failures
  // (recalculating / publishing) rather than resetting the whole workflow.
  const lastErrorPhaseRef = useRef(null);
  // Diagnostics from the electronic verify step: the failed phase, whether
  // settings/result matched, and the expected/actual fingerprints. Written by
  // performElectronicUpdate.verify, read by the catch block so the terminal
  // trace records the true failure cause instead of a stale "history-save".
  const verifyDiagnosticsRef = useRef(null);
  // Separate diagnostics for the RESTORE verify. A successful restore verify
  // must never erase the failed-apply diagnostics the catch block records, so
  // restore writes to this ref and the catch block reads both.
  const restoringDiagnosticsRef = useRef(null);
  // Optimisation Plan runs are evidence-only and tracked separately from the
  // full auto-applying workflow, so the two never share a busy flag.
  // (Owned by useRunOptimisationPlan below.)
  const adiDecisionRef = useRef(null); // ADI reasoning output for the completed optimisation

  // Refs for live values that must be read during the async orchestration.
  // The `shared` context value is replaced on every state change, so the
  // closure captured at handleStart time would be stale. These refs are
  // updated on every render so the async loop always reads the latest.
  const sharedRef = useRef(shared);
  sharedRef.current = shared;
  const automaticSearch = useRef(null);
  useEffect(() => {
    const search = automaticSearch.current;
    if (!search || search.superseded || phaseRef.current !== "optimising" ||
        getLatestOptimiserRun(projectId, versionId)?.runId !== search.runId ||
        !automaticSearchSuperseded(search, shared)) return;
    search.superseded = true;
    // Stop this engine only. Never cancel the new foreground calculation
    // or record a deliberate user cancellation.
    if (getImproveBassV2State(projectId, versionId)?.status === "running") {
      requestCancel(projectId, versionId);
    }
  }, [projectId, versionId, shared?.cacheKey, shared?.baseDesignFingerprint, shared?.targetKey]);
  const subInstancesRef = useRef(subwooferInstances);
  subInstancesRef.current = subwooferInstances;

  // ── Check if a subwoofer model is active ──
  const hasActiveSubModel = React.useMemo(() => {
    const instances = Array.isArray(subwooferInstances) ? subwooferInstances : [];
    return instances.some((i) => i?.enabled !== false && i?.model);
  }, [subwooferInstances]);

  const resolvedAmplifierPowerPerSubW = Number.isFinite(Number(amplifierPowerPerSubW))
    ? Number(amplifierPowerPerSubW)
    : Number.isFinite(Number(appState?.splConfig?.subwooferAmplifierPowerW))
      ? Number(appState.splConfig.subwooferAmplifierPowerW)
      : DEFAULT_SUB_AMPLIFIER_POWER_PER_SUB_W;


  const liveElectronicRef=useRef(null);
  liveElectronicRef.current={projectId,versionId,shared,appState,subwooferInstances,roomDims,seatingPositions,
    frontSubsCfg,rearSubsCfg,amplifierPowerPerSubW:resolvedAmplifierPowerPerSubW};
  const performElectronicUpdate=async receipt=>{
    const before=receipt.before,after=receipt.after;
    const verifyIntegration = receipt.integrationResponseBasis === "combined-lcr-sub" ||
      (!receipt.integrationResponseBasis && !!receipt.physicalContext?.integrationContext);
    // PER-COMMIT preCommitCacheKey: the cacheKey is captured immediately before
    // EACH commit (apply and restore) inside commit(), not once before the
    // transaction. A single key captured once is the BASELINE; using it for the
    // restore verify would wait for baseline !== baseline forever, or dispatch
    // on the still-applied candidate key before the rollback settles. Each verify
    // waits for the bass owner to advance past the key captured before ITS
    // commit. (Mirrors handlePhysicalRecalculate's fingerprint-advancement wait.)
    const preCommitKeyRef={current:sharedRef.current?.cacheKey||null};
    globalThis.__sp11?.("transaction");
  return withElectronicPersistence(projectId,versionId,async io=>{
      if(!settingsEqual(await io.readback(),before))throw new Error("The saved starting settings changed. Run ADI again.");
      const guard=()=>{
        const live=liveElectronicRef.current;
        if(!io.current() || live.projectId!==projectId || live.versionId!==versionId || phaseRef.current==="cancelled")return false;
        if(receipt.operation!=="restore" && getLatestOptimiserRun(projectId,versionId)?.runId!==receipt.runId)return false;
        const context=electronicContextFromUi(live);
        return stable(physicalContext(context))===stable(receipt.physicalContext) &&
          (settingsEqual({instances:live.subwooferInstances,crossover:live.appState?.splConfig?.crossover},before) ||
           settingsEqual({instances:live.subwooferInstances,crossover:live.appState?.splConfig?.crossover},after));
      };
      const commit=(settings,record)=>{
        if(!io.current())return;
        const liveSettings={instances:liveElectronicRef.current.subwooferInstances,crossover:liveElectronicRef.current.appState?.splConfig?.crossover};
        if(!settingsEqual(liveSettings,before) && !settingsEqual(liveSettings,after))return;
        // Capture the cacheKey immediately before the React state mutation so
        // the corresponding verify waits for the advance caused by THIS commit.
        preCommitKeyRef.current=sharedRef.current?.cacheKey||null;
        // The plan store binds synchronously to the rendered design. Commit the
        // acknowledged receipt before the verified plan can notify that store.
        const commitSettings = record.status === "verified" ? flushSync : unstable_batchedUpdates;
        commitSettings(()=>{
          commitInstances(settings.instances);
          liveElectronicRef.current.appState.updateGlobalSpl({crossover:settings.crossover,bassAdiReceipt:record});
        });
      };
      const verify=async(settings,restoring=false)=>{
        phaseRef.current="recalculating";setRecalculating(projectId,versionId);
        const expected=restoring?receipt.beforeResult:receipt.expectedResult;
        const tuning=restoring?receipt.beforeEffectiveTuning:receipt.expectedEffectiveTuning;
        const preCommitCacheKey=preCommitKeyRef.current;
        // Delegated scheduling: settings settle wait, cacheKey advancement wait
        // (applies to BOTH apply and restore — a stale restored-design handler
        // must never be scheduled), authoritative-settings confirmation before
        // dispatch (real recommendationSettingsMatch so a geometry/cache advance
        // cannot masquerade as the requested electronic change), onCalculate
        // dispatch with the fingerprint captured AT DISPATCH, then publication
        // wait with pinned result/currentJob/cacheKey match. The identity guard
        // (io.current + project/version) runs every wait poll. Per-commit
        // preCommitCacheKey: commit() captured the key immediately before THIS
        // commit, so restore waits past the applied key, not the baseline.
        const scheduling=await verifyRecalculationScheduling({
          sharedRef,phaseRef,
          readLiveSettings:()=>{const live=liveElectronicRef.current;return{instances:live?.subwooferInstances,crossover:live?.appState?.splConfig?.crossover};},
          targetSettings:settings,
          preCommitCacheKey,
          identityGuard:()=>{const live=liveElectronicRef.current;return !!live && live.projectId===projectId && live.versionId===versionId && !!io.current();},
          authoritativeSettingsMatch:()=>recommendationSettingsMatch(sharedRef.current?.authoritative,{crossover:settings.effectiveCrossover||settings.crossover,tuning}),
          noOp:stable(before.instances) === stable(after.instances),
          allowReuseExisting:!verifyIntegration || sharedRef.current?.authoritative?.status === "ready",
          waitForPublication:(ref,phRef)=>waitForCurrentPublication(ref,phRef),
        });
        const writeDiag=(d)=>{const rec={phase:"recalculating",...d,preCommitCacheKey,
          integrationVerification: {
            required: verifyIntegration,
            responseStatus: sharedRef.current?.authoritative?.status || null,
            responseReason: sharedRef.current?.authoritative?.reason || null,
            combinedAvailable: sharedRef.current?.authoritative?.combinedSystem?.available === true,
            combinedRspPoints: sharedRef.current?.authoritative?.combinedSystem?.combinedBySeat?.rsp?.length || 0,
          },
          actualCacheKey:sharedRef.current?.cacheKey||null,
          actualResultFingerprint:sharedRef.current?.completedBassAuthority?.contract?.job?.resultFingerprint||null,
          actualCurrentJobFingerprint:sharedRef.current?.completedBassAuthority?.contract?.job?.currentJobFingerprint||null};
          if(restoring)restoringDiagnosticsRef.current=rec;else verifyDiagnosticsRef.current=rec;};
        if(!scheduling.ok){
          writeDiag({schedulingReason:scheduling.reason,targetCacheKey:scheduling.dispatchFingerprint||null,
            dispatchFingerprint:scheduling.dispatchFingerprint||null,
            resultFingerprint:scheduling.resultFingerprint||null,
            currentJobFingerprint:scheduling.currentJobFingerprint||null,
            currentCacheKey:scheduling.currentCacheKey||null,
            error:scheduling.error||null,
            verificationFailure:buildVerificationFailureDiagnostics({
              settingsMatch:null,resultMatch:null,reason:scheduling.reason,
              schedulingReason:scheduling.reason,error:scheduling.error||null,
              expectedTuning:tuning,expectedResult:expected,
              expectedPhysicalContext:receipt.physicalContext,
              actualPhysicalContext:physicalContext(electronicContextFromUi(liveElectronicRef.current)),
              fingerprints:{dispatchFingerprint:scheduling.dispatchFingerprint,...scheduling},
            })});
          return {ok:false,diagnostics:restoring?restoringDiagnosticsRef.current:verifyDiagnosticsRef.current};
        }
        const state=sharedRef.current;
        const targetCacheKey=scheduling.dispatchFingerprint||state?.cacheKey||null;
        if(!Array.isArray(tuning)||!tuning.length){
          writeDiag({settingsMatch:null,resultMatch:null,targetCacheKey,reason:"missing-tuning",
            verificationFailure:buildVerificationFailureDiagnostics({
              settingsMatch:null,resultMatch:null,reason:"missing-tuning",
              expectedTuning:null,expectedResult:expected,
              expectedPhysicalContext:receipt.physicalContext,
              actualPhysicalContext:physicalContext(electronicContextFromUi(liveElectronicRef.current)),
              fingerprints:{targetCacheKey},
            })});
          return {ok:false,diagnostics:restoring?restoringDiagnosticsRef.current:verifyDiagnosticsRef.current};
        }
        const settingsMatch=recommendationSettingsMatch(state.authoritative,{crossover:settings.effectiveCrossover||settings.crossover,tuning});
        const actualResult = verifyIntegration
          ? await evaluateCurrentIntegration(state.authoritative, receipt.confirmationCorrectability,
              (raw, params) => confirmInstalledIntegration(raw, params, targetCacheKey))
          : extractAuthorityForComparison(state.completedBassAuthority);
        // The UI can change during confirmation. Recheck the version, exact
        // calculation, integration identity and live settings before accepting.
        const latest = sharedRef.current;
        if (verifyIntegration && (!guard() || latest?.cacheKey !== targetCacheKey
          || latest?.targetKey !== state.targetKey
          || latest?.completedBassAuthority?.contract?.job?.resultFingerprint !== targetCacheKey
          || latest?.completedBassAuthority?.contract?.job?.currentJobFingerprint !== targetCacheKey
          || stable(latest?.authoritative?.integrationIdentity) !== stable(state.authoritative.integrationIdentity)
          || !recommendationSettingsMatch(latest.authoritative,{crossover:settings.effectiveCrossover||settings.crossover,tuning}))) {
          return {ok:false,diagnostics:{reason:"identity-changed-during-integration-confirmation"}};
        }
        const resultMatch=comparisonResultsMatch(actualResult,expected);
        if(!settingsMatch||!resultMatch){
          writeDiag({settingsMatch,resultMatch,targetCacheKey,
            reason:!settingsMatch?"settings-mismatch":"result-mismatch",
            verificationFailure:buildVerificationFailureDiagnostics({
              settingsMatch,resultMatch,reason:!settingsMatch?"settings-mismatch":"result-mismatch",
              expectedTuning:tuning,actualSources:state.authoritative?.sources,
              expectedResult:expected,actualResult,
              expectedPhysicalContext:receipt.physicalContext,
              actualPhysicalContext:physicalContext(electronicContextFromUi(liveElectronicRef.current)),
              fingerprints:{targetCacheKey,
                actualCacheKey:sharedRef.current?.cacheKey||null,
                actualResultFingerprint:sharedRef.current?.completedBassAuthority?.contract?.job?.resultFingerprint||null,
                actualCurrentJobFingerprint:sharedRef.current?.completedBassAuthority?.contract?.job?.currentJobFingerprint||null,
                preCommitCacheKey},
            })});
          return {ok:false,diagnostics:restoring?restoringDiagnosticsRef.current:verifyDiagnosticsRef.current};
        }
        // A successful restore verify must NEVER erase the failed-apply
        // diagnostics the catch block reads — restore writes its own ref.
        if(restoring)restoringDiagnosticsRef.current=null;else verifyDiagnosticsRef.current=null;
        return {ok:true,fingerprint:state.cacheKey,levels:resultLevels(actualResult),integrationIdentity:state.authoritative.integrationIdentity};
      };
      return executeElectronicTransaction({before,after,receipt,persist:io.persist,readback:io.readback,commit,verify,guard});
    });
  };
  const restoreElectronicSettings=async()=>{
    const currentReceipt=liveElectronicRef.current.appState?.splConfig?.bassAdiReceipt;
    const receipt=currentReceipt?.status==="verified"||currentReceipt?.status==="verifying"?currentReceipt:currentReceipt?.restoreReceipt;
    if(!receipt?.before || !receipt?.after || isBusy)return;
    try{
      phaseRef.current="applying";setApplying(projectId,versionId);
      await performElectronicUpdate({...receipt,operation:"restore",runId:receipt.runId+":restore",
        before:receipt.after,after:receipt.before,beforeResult:receipt.expectedResult,expectedResult:receipt.beforeResult,
        beforeEffectiveTuning:receipt.expectedEffectiveTuning,expectedEffectiveTuning:receipt.beforeEffectiveTuning,
        beforeLevels:receipt.afterLevels,changes:changedSettings(receipt.after,receipt.before)});
      setComplete(projectId,versionId,{},null,false);
    }catch(error){
      // A restore failure during the recalculate/verify phase is a post-apply
      // recalculation/publication failure for the restored design: record the
      // recalculating phase so Retry routes to the recovery orchestrator
      // (which re-dispatches the calculation) instead of falling back to
      // handleReset, which would recreate the defect. phaseRef is "recalculating"
      // only when verify was running (performElectronicUpdate sets it before
      // the recalc); a pre-recalc persistence/guard failure leaves it
      // "applying" and is not routed to recovery.
      const isVerifyFailure = phaseRef.current === "recalculating";
      if (isVerifyFailure) lastErrorPhaseRef.current = "recalculating";
      setWorkflowError(projectId, versionId, error.message, isVerifyFailure ? "recalculating" : null);
    }
    finally{phaseRef.current="idle";}
  };

  const bassActionDisabled = disabled
    || !hasActiveSubModel
    || shared?.canCalculate !== true;

  const isBusy = ["calculating", "optimising", "applying", "recalculating", "publishing"].includes(workflowState.status);
  // Unified calculation state: a real calculation may be in progress even
  // when the workflow store is idle (background auto-calculate). Cancel must
  // be visible whenever a real active job exists.
  const isCalculating = isBusy || shared?.calculationInProgress === true;
  const bassLifecycleState = shared?.bassLifecycleState || BASS_LIFECYCLE_STATE.IDLE;

  // Why the ADI Optimisation Plan cannot run against the current design.
  // null = it can run. Every reason carries its own next step, so the journey
  // card is never a dead end.
  const optimisationRunBlockReason = React.useMemo(() => {
    const p14Selection = resolveP14TargetSelectionState(appState?.splConfig || null);
    return resolveOptimisationPlanRunBlock({
      hasActiveSubModel,
      hasCanonicalInstances,
      // A published result proves a target was selected; only an uncalculated
      // design can be missing its target.
      targetSelected: shared?.hasCurrentResult === true ? true : !p14Selection.noP14TargetSelected,
      authorityStatus: shared?.completedBassAuthority?.authorityStatus || null,
      needsRecalculation: bassLifecycleState === BASS_LIFECYCLE_STATE.STALE_NEEDS_RECALCULATION,
      calculationInProgress: shared?.calculationInProgress === true,
      lastOutcome: shared?.calculationOutcome || null,
      errorMessage: shared?.terminalMessage || null,
      canCalculate: shared?.canCalculate === true,
      hasCurrentResult: shared?.hasCurrentResult === true,
    });
  }, [
    hasActiveSubModel, hasCanonicalInstances, appState?.splConfig,
    shared?.hasCurrentResult, shared?.completedBassAuthority?.authorityStatus,
    bassLifecycleState, shared?.calculationInProgress, shared?.calculationOutcome,
    shared?.terminalMessage, shared?.canCalculate,
  ]);

  // The ADI journey action — evidence only, never applies a lever.
  const { runOptimisationPlan, planRunStatus, planRunError } = useRunOptimisationPlan({
    projectId,
    versionId,
    sharedRef,
    subInstancesRef,
    phaseRef,
    roomDims,
    seatingPositions,
    frontSubsCfg,
    rearSubsCfg,
    amplifierPowerPerSubW: resolvedAmplifierPowerPerSubW,
    appState,
    hasCanonicalInstances,
    waitForCurrentPublication,
  });
  const savedJointPlan = useOptimiserPlanAuthority(projectId, versionId);
  const latestJointRun = useLatestOptimiserRun(projectId, versionId);
  const [jointOperation, setJointOperation] = useState(null);
  const jointReceiptState = resolveCrossoverReceiptState({
    record: appState?.splConfig?.crossoverRecommendation, plan: savedJointPlan,
    latestRun: latestJointRun, versionId, projectId, fingerprint: shared?.cacheKey,
    operation: jointOperation, runStatus: planRunStatus,
    calculationInProgress: shared?.calculationInProgress,
  });
  // hasActiveJob: composite of independent job-tracking signals (not an alias
  // of isBusy or calculationInProgress). Observes whether ANY real cancellable
  // job exists right now — background calculation, V2 optimiser, or heavy action.
  const hasActiveJob = Boolean(
    shared?.calculationInProgress
    || v2State?.status === "running"
    || v2State?.status === "awaiting_stage2"
    || heavyAction?.status === "requested"
    || heavyAction?.status === "running"
  );
  // A current bass publication can coexist with a running evidence-only plan.
  // Its active jobs use the same cancel handler even though bass itself is complete.
  const canCancel = canCancelBassCalculation(bassLifecycleState, hasActiveJob)
    || (planRunStatus === "running" && hasActiveJob);
  const isTimedOut = bassLifecycleState === BASS_LIFECYCLE_STATE.TIMED_OUT && !isCalculating;
  // Stale: published result exists but the subwoofer design has changed.
  // The designer must see "Update Bass Performance" — not be forced back to
  // Choose Starting Layout.
  const isStale = bassLifecycleState === BASS_LIFECYCLE_STATE.STALE_NEEDS_RECALCULATION;

  // Why the calibration apply action cannot run yet. These are the SAME gates
  // the workflow itself enforces, stated before the press — so pressing it can
  // never be a silent no-op. Null = it can run.
  const reoptimiseDisabledReason = !hasActiveSubModel
    ? "Select a subwoofer model and quantity before optimising."
    : shared?.canCalculate !== true
      ? "The bass calculation is not ready for this design yet. Let the design settle, then try again."
      : null;

  // ── Main orchestration: triggered by the OPTIMISE & CALCULATE button ──
  const handleStart = useCallback(async ({ manual = false } = {}) => {
    globalThis.__sp11?.("origin",manual);if(manual)window.__sp11Setup=null;
    if (runningRef.current) return;
    if (bassActionDisabled || !hasCanonicalInstances) return;

    runningRef.current = true;
    verifyDiagnosticsRef.current = null;
    restoringDiagnosticsRef.current = null;
    phaseRef.current = "calculating";
    startWorkflow(projectId, versionId);

    // ── RUN IDENTITY — ONE AUTHORITY FOR BOTH ENTRY ROUTES ──
    // The Re-test Bass Optimisation route (runCalibrationAutoApply → handleStart)
    // mints the SAME run identity the Run ADI Again route mints
    // (useRunOptimisationPlan → beginOptimiserRun). The run id belongs to the
    // RUN, not to the winner or the actionability: it is created once here, at
    // the start of this execution, and survives through the engine, the plan
    // build, the result save, the save acknowledgement and the run history —
    // regardless of entry button, winner existence or terminal outcome.
    const startingBase = sharedRef.current?.baseDesignFingerprint;
    const startingTarget = sharedRef.current?.targetKey;
    const activeRun = beginOptimiserRun(projectId, versionId);
    beginRunTimings(projectId, versionId, activeRun.runId);

    // Durable history + failure-evidence helpers, mirroring useRunOptimisationPlan
    // so both routes write through the same authorities and the same runId.
    let measuredRuntime = null;
    let traceStage = "preflight";
    const trace = {
      runId: activeRun.runId,
      projectId,
      versionId,
      designFingerprint: sharedRef.current?.cacheKey || null,
      engineStatus: null,
      baselineValid: null,
      electronicCandidateId: null,
      electronicIsCurrentFallback: null,
      placementGate: null,
      seatingGate: null,
      terminalOutcome: null,
      planSave: "not_requested",
      historySave: "not_requested",
      firstIssue: null,
    };
    // Keep arbitrary exception text, stack traces and response payloads out
    // of the persisted diagnostic. The stage and error class are sufficient
    // to locate the exception in the browser's developer tools.
    const recordIssue = (stage, message, kind) => {
      trace.firstIssue ??= { stage, message, kind };
    };
    const attachTrace = (record) => ({
      ...record,
      terminalTrace: { ...trace },
    });
    const saveTracedRecord = (record) => {
        if (getLatestOptimiserRun(projectId, versionId)?.runId !== activeRun.runId) return;
        trace.planSave = "requested";
        setOptimiserPlanAuthority(projectId, versionId,
          mergeAppliedLeverRecords(getOptimiserPlanAuthority(projectId, versionId), attachTrace(record)));
    };
    // The plan actionability decided at the save boundary, used at the terminal
    // history row so a winnerless re-test records "no_useful_improvement" rather
    // than "actionable_plan".
    let runTerminalStatus = "actionable_plan";
    // ── OPTIMISER COMPLETION IS A SEPARATE LIFECYCLE EVENT FROM PUBLICATION ──
    // Once the optimiser engine returns a result (not cancelled/error/blocked),
    // the run has completed. A later publication failure (HTTP 429, timeout)
    // must NOT relabel this run as "failed" or erase its history — the optimiser
    // completed, only the publication failed.
    let optimiserCompleted = false;
    const logRunHistory = (facts = {}) => {
      recordRunTiming(projectId, versionId, RUN_TIMING.USER_TERMINAL);
      const timings = getRunTimings(projectId, versionId);
      const live = sharedRef.current;
      trace.historySave = "requested";
      return persistOptimiserRunHistory({
        runId: activeRun.runId,
        projectId,
        versionId,
        designFingerprint: live?.cacheKey || null,
        resultFingerprint: live?.completedBassAuthority?.contract?.job?.resultFingerprint
          || live?.currentFingerprint || null,
        startedAt: activeRun.startedAt,
        planSavedAt: runTimingAt(timings, RUN_TIMING.SAVE_COMPLETED) || null,
        userTerminalAt: runTimingAt(timings, RUN_TIMING.USER_TERMINAL)
          || new Date().toISOString(),
        terminalAt: runTimingAt(timings, RUN_TIMING.USER_TERMINAL)
          || new Date().toISOString(),
        ...facts,
        workerCalls: measuredRuntime ? {
          total: measuredRuntime.workerCallCount || 0,
          canonicalConfirmations: measuredRuntime.counts?.canonicalConfirmations || 0,
          integrationCanonicalConfirmations: measuredRuntime.counts?.integrationCanonicalConfirmations || 0,
          roomSimulationCalls: (measuredRuntime.counts?.roomSimulationCalls || 0)
            + (measuredRuntime.stage2?.roomSimulationCalls || 0),
          batchedReceiverEvaluations: measuredRuntime.counts?.batchedReceiverEvaluations || 0,
          stage2Jobs: (measuredRuntime.stage2?.placementCount || 0)
            + (measuredRuntime.stage2?.confirmationCount || 0),
        } : null,
        runtimeBreakdown: {
          ...(summariseElectronicStageBreakdown({ runtimeMetrics: measuredRuntime }) || {}),
          runId: activeRun.runId,
          timings: buildPersistedRunTimings(timings),
        },
        engineRevision: measuredRuntime?.engineRevision || null,
      }).then((receipt) => {
        trace.historySave = receipt?.ok === true ? "acknowledged" : "failed";
        if (trace.historySave === "failed") recordIssue("history-save", "History write was not acknowledged.", "save_failure");
        return receipt;
      }, (error) => {
        trace.historySave = "failed";
        recordIssue("history-save", "History write threw an exception.", "save_failure");
        throw error;
      });
    };
    const saveRunFailure = (reason, extra = {}) => {
      const current = sharedRef.current;
      if (canRetainApplicableResult(getOptimiserPlanAuthority(projectId, versionId), {
        projectId, versionId, currentDesignFingerprint: current?.cacheKey || null,
      })) return;
      const evidence = buildOptimiserRunEvidence({
        identity: {
          projectId,
          versionId,
          designFingerprint: current?.cacheKey || null,
          resultFingerprint: current?.completedBassAuthority?.contract?.job?.resultFingerprint
            || current?.currentFingerprint || null,
          cacheKey: current?.cacheKey || null,
          baseDesignFingerprint: current?.baseDesignFingerprint || null,
          baselineParity: extra.baselineParity || null,
        },
        baselineParity: extra.baselineParity || null,
        failureReason: reason,
        runIdentity: activeRun,
      });
      if (evidence) {
        trace.terminalOutcome ??= evidence.terminalOutcome || null;
        saveTracedRecord(evidence);
      }
    };

    try {
      // ── Phase 1: Preflight — FAST PATH vs SLOW PATH ──
      // The Re-test route previously called onCalculate() unconditionally and
      // waited for the current bass publication BEFORE starting the optimiser
      // search. When the bass authority is already AUTHORITATIVE, current and
      // fingerprint-matched, that recalculation produces no new engineering
      // authority — on the audited Case C baseline it wasted ~27.4 s of
      // pre-search work. Reuse the existing currentness authority so the search
      // starts directly against the baseline that already describes the design.
      //
      // This READS the existing authority: it never creates a new bass
      // publication. The baseline identity (resultFingerprint, designFingerprint)
      // the optimiser receives is the same it would have received after an
      // unnecessary recalculation. If the authority is missing, stale,
      // fingerprint-mismatched or lacks baseline evidence, take the slow path —
      // never optimise against a stale or incomplete baseline.
      const sharedStart = sharedRef.current;
      const preflight = canReuseCurrentBaselineForOptimiser(sharedStart);
      if (preflight.reuse) {
        // Fast path: baseline already current — start the search directly.
        // No onCalculate(), no waitForCurrentPublication().
        recordRunTiming(projectId, versionId, RUN_TIMING.CALCULATION_COMPLETE);
      } else {
        // Slow path: missing / stale / fingerprint-mismatch / incomplete
        // baseline. Recalculate so the optimiser runs against a genuine
        // current authority, then wait for its publication.
        if (typeof sharedStart?.onCalculate === "function") {
          sharedStart.onCalculate();
        }
        if (!(await waitForCurrentPublication(sharedRef, phaseRef))) {
          // The preflight wait returns false ONLY on an explicit user cancel
          // (phaseRef === "cancelled"). The run ID was already minted above, so
          // this started run must receive its own terminal receipt: a cancelled
          // record, never an acoustic failure. Without this, refresh could
          // discard the in-memory run authority and restore the previous run's
          // result as though this run never happened.
          const cancelReason = "Optimisation cancelled by the user before completion.";
          recordIssue("preflight", "Cancelled during publication readiness wait.", "cancelled");
          trace.terminalOutcome = "cancelled";
          saveRunFailure(cancelReason, { terminalOutcome: "evaluation_incomplete" });
          logRunHistory({
            terminalStatus: "cancelled",
            publicationStatus: "not_attempted",
            publicationError: null,
          }).catch(() => null);
          setCancelled(projectId, versionId);
          return;
        }
        recordRunTiming(projectId, versionId, RUN_TIMING.CALCULATION_COMPLETE);
      }

      // Phase 2: Run V2 optimisation
      phaseRef.current = "optimising";
      setOptimising(projectId, versionId);

      // Pass the SAME runId minted by beginOptimiserRun above into the engine
      // — the same argument/contract as the Run ADI Again route. The engine
      // threads it into every runtimeMetrics record and the V2 optimisation
      // params, so the Stage 2 wait, the search and the saved plan reconcile
      // as ONE run. No second id is minted.
      traceStage = "engine";
      trace.designFingerprint = sharedRef.current?.cacheKey || null;
      const search = manual ? null : { projectId, versionId, runId: activeRun.runId,
        key: trace.designFingerprint, base: startingBase, target: startingTarget, superseded: false };
      automaticSearch.current = search;
      const superseded = () => !!search && (search.superseded || automaticSearchSuperseded(search, sharedRef.current));
      globalThis.__sp11?.("adi-start",activeRun.runId,trace.designFingerprint?.slice(0,24));if(window.__sp11Compare && window.parent!==window && location.hostname==="preview--sound-proof-cinema-designer.base44.app" && projectId==="6b1eb2c6945f6dcddaaa5d2b" && versionId==="6b1eb2dc8759101cc09e8517"){window.__sp11Compare=false;window.__sp11Load?.()}
  const result = await runOptimisation({
        projectId,
        versionId,
        runId: activeRun.runId,
        superseded,
        shared: sharedRef.current,
        subwooferInstances: subInstancesRef.current,
        roomDims,
        seatingPositions,
        frontSubsCfg,
        rearSubsCfg,
        amplifierPowerPerSubW: resolvedAmplifierPowerPerSubW,
        subwooferBottomHeightM: frontSubsCfg?.bottomHeightM ?? rearSubsCfg?.bottomHeightM ?? 0,
        appState,
      });

      globalThis.__sp11?.("adi-end",result.status);
  measuredRuntime = result.runtimeMetrics || measuredRuntime;
      trace.engineStatus = result.status || null;
      trace.superseded = getLatestOptimiserRun(projectId, versionId)?.runId !== activeRun.runId;
      if (trace.superseded) return;
      if (superseded() && phaseRef.current !== "cancelled") {
        trace.superseded = true;
        trace.terminalOutcome = "evaluation_incomplete";
        trace.engineStatus = "stale";
        recordRunTiming(projectId, versionId, RUN_TIMING.USER_TERMINAL);
        resetWorkflow(projectId, versionId);
        resetImproveBassV2(projectId, versionId);
        return;
      }
      const engineSelection = result.selection;
      const hierarchy = engineSelection?.hierarchyGateDiagnostics;
      trace.baselineValid = engineSelection?.baselineValidation?.valid ?? result.baselineParity?.valid
        ?? (result.status === "blocked" ? false : null);
      trace.electronicCandidateId = hierarchy?.electronicCandidateId || null;
      trace.electronicIsCurrentFallback = hierarchy?.electronicIsCurrentFallback ?? null;
      trace.placementGate = hierarchy?.placementGate ?? null;
      trace.seatingGate = hierarchy?.seatingGate ?? null;
      const firstIssue = engineSelection?.evaluationIssues?.[0];
      if (firstIssue) recordIssue(firstIssue.stage || "engine", "Engine reported an evaluation issue. See saved evaluation evidence.", "evaluation_issue");
      traceStage = "engine-return";
      if (result.status === "cancelled") {
        // Only an explicit user Cancel is a user cancellation. Other stop
        // reasons (inputs-incomplete, user-interaction, superseded, etc.) are
        // preserved as evaluation_incomplete with the actual reason.
        const userCancel = result.reason === "user-cancel";
        recordIssue(traceStage, userCancel ? "Cancelled by the designer." : "Execution stopped before completion.", userCancel ? "cancelled" : "incomplete");
        trace.terminalOutcome = userCancel ? "cancelled" : "evaluation_incomplete";
        const stopReason = result.reason || result.error || null;
        const reason = userCancel
          ? "Optimisation cancelled by the user before completion."
          : (stopReason
            ? `The optimisation stopped before it could complete (${stopReason}). Re-run the Optimisation Plan.`
            : "The optimisation stopped before it could complete. Re-run the Optimisation Plan.");
        logRunHistory({
          terminalStatus: userCancel ? "cancelled" : "evaluation_incomplete",
          publicationStatus: "not_attempted",
          publicationError: userCancel ? null : reason,
        }).catch(() => null);
        setCancelled(projectId, versionId);
        return;
      }
      if (result.status === "error" || result.status === "stale") {
        const reason = result.error || "Optimisation failed.";
        recordIssue(traceStage, result.status === "stale" ? "Design identity changed during execution." : "Optimiser returned an error.", result.status);
        // The failed run still carries its own runId in the saved terminal
        // evidence and history — run identity never depends on a winner.
        saveRunFailure(reason, { baselineParity: result.baselineParity || null });
        logRunHistory({
          terminalStatus: "failed",
          publicationStatus: "not_attempted",
          publicationError: reason,
        }).catch(() => null);
        // A design that moved on during the run is an expected supersession, not a failure.
        setWorkflowError(projectId, versionId, reason, null,
          result.status === "stale" ? EXPECTED_OPTIMISER_STOP.SUPERSEDED : result.code === "CURRENT_PLACEMENT_REJECTED" ? result.code : null);
        return;
      }
      if (result.status === "blocked") {
        // The optimiser baseline must be the published bass result. With no
        // matching completed authority the run stopped before evaluating
        // anything: state the reason and stop — nothing is auto-applied. The
        // block is still saved as terminal run evidence with the run's own
        // identity, so the panel states it after refresh and the history row
        // carries the runId.
        recordIssue(traceStage, "Current bass authority did not pass preflight.", "blocked");
        trace.terminalOutcome = "blocked";
        const blockedShared = sharedRef.current;
        const blockedEvidence = buildOptimiserRunEvidence({
          identity: {
            projectId,
            versionId,
            designFingerprint: blockedShared?.cacheKey || null,
            resultFingerprint: blockedShared?.completedBassAuthority?.contract?.job?.resultFingerprint
              || blockedShared?.currentFingerprint || null,
            cacheKey: blockedShared?.cacheKey || null,
            baseDesignFingerprint: blockedShared?.baseDesignFingerprint || null,
            baselineParity: result.baselineParity || null,
          },
          baselineParity: result.baselineParity || null,
          runIdentity: activeRun,
        });
        if (blockedEvidence && !canRetainApplicableResult(getOptimiserPlanAuthority(projectId, versionId), {
          projectId, versionId, currentDesignFingerprint: sharedRef.current?.cacheKey || null,
        })) saveTracedRecord(blockedEvidence);
        logRunHistory({
          terminalStatus: "blocked",
          publicationStatus: "not_attempted",
          publicationError: result.error || null,
        }).catch(() => null);
        // The baseline was not yet current: an expected incomplete state, not a failure.
        setWorkflowError(projectId, versionId, result.error, null, EXPECTED_OPTIMISER_STOP.BLOCKED);
        return;
      }

      // ── ADI: Consume the optimiser's authoritative result ──────────
      // ADI is a pure reasoning module. It receives the optimiser's
      // selection (with correctability classification attached by the
      // orchestrator) and produces an engineering explanation. ADI never
      // generates candidates, validates constraints, or ranks — it
      // interprets the optimiser's decision.
      try {
        const selection = result.selection;
        const baseline = selection?.currentResult || null;
        adiDecisionRef.current = runEngineeringDecisionModel({
          optimiserResult: selection,
          currentResult: baseline,
          designObjectives: {
            p14TargetDb: shared?.authoritative?.requested?.selectedP14TargetDb
              || shared?.completedBassAuthority?.p14TargetDb
              || 0,
            p18TargetHz: null,
          },
          context: {
            subwooferCount: subInstancesRef.current?.filter((s) => s.enabled !== false).length || 0,
            roomDims,
            seatingPositions,
          },
        });
      } catch {
        adiDecisionRef.current = null;
      }

      // Persist the exact ADI decision shown for each published fingerprint.
      // Existing calibration can end this workflow before the auto-apply path;
      // a first-run auto-apply calls this again after its final recalculation.
      // ── The calibration decision, made ONCE for this run ──
      // Every calibration candidate the run itself confirmed (delay, gain,
      // polarity, phase — never a physical change) is put to the decision
      // authority. The strongest qualifying candidate is the one applied; every
      // other one states why it was not. Recorded with the run's evidence and
      // reused by the apply step below, so the panel and the apply path can never
      // disagree about what ADI did.
      const calibrationApplication = resolveCalibrationApplicationPlan({
        baseline: result.selection?.currentResult || null,
        selection: result.selection,
        objectives: result.selection?.objectives || null,
        instances: subInstancesRef.current,
        appliedCalibration: getAppliedCalibrationAuthority(projectId, versionId),
      });
      let calibrationApplied = false;

      // ── SPLIT PUBLISHER: plan-save (terminal boundary) + recommendation-publish (background) ──
      // The plan save is the designer's terminal boundary: the moment it lands the
      // run has a verdict. The recommendation publication is secondary work that
      // happens after the terminal card is visible — it never blocks the UI and
      // its failure never relabels a completed run. ONE publication per fingerprint:
      // the no-apply path publishes once against the current fingerprint; the
      // apply path publishes once against the post-recalculation fingerprint.
      const saveOptimiserPlanForTerminal = (willApply) => {
        traceStage = "plan-construction";
        const fingerprint = sharedRef.current?.completedBassAuthority?.contract?.job?.resultFingerprint
          || sharedRef.current?.completedBassAuthority?.currentFingerprint
          || null;
        if (!fingerprint) {
          recordIssue(traceStage, "Completed result fingerprint unavailable.", "missing_authority");
          return { fingerprint: null, persistedPlan: null, runEvidence: null, actionability: null, decision: null };
        }
        const currentShared = sharedRef.current;
        const decision = runEngineeringDecisionModel({
          optimiserResult: getImproveBassV2State(projectId, versionId),
          currentResult: buildAdiBassEvidence(currentShared?.completedBassAuthority),
          designObjectives: {
            p14TargetDb: currentShared?.authoritative?.requested?.selectedP14TargetDb,
            p14Level: currentShared?.authoritative?.requested?.requestedLevel,
            p18TargetBasis: currentShared?.authoritative?.requested?.p18TargetBasis,
          },
          context: {
            subwooferCount: subInstancesRef.current?.filter((i) => i?.enabled !== false && i?.model).length || 0,
            roomDims,
            seatingPositions,
          },
        });
        // Both identity domains from the canonical winner: the V2 start
        // fingerprint (inputIdentity) and the live cache key (baselineCacheKey).
        // Each is checked against its OWN authority in identity proof — never
        // cross-domain.
        const winnerInputIdentity = result.inputIdentityAuthority || null;
        const winnerBaselineCacheKey = result.selection?.winner?.baselineCacheKey || null;
        const currentCrossover = appState?.splConfig?.crossover || null;
        const rspAuthority = {
          rspMode: appState?.rspMode || null,
          manualRspY_m: appState?.manualRspY_m ?? null,
          manualRspX_m: appState?.manualRspX_m ?? null,
          designated_rsp_seat_id: appState?.designatedRspSeatId || null,
        };
        const optimiserPlan = buildOptimiserPlan({
          selection: result.selection,
          baseline: result.selection?.currentResult || null,
          identity: {
            projectId,
            versionId,
            designFingerprint: currentShared?.cacheKey || null,
            resultFingerprint: fingerprint,
            baselineParity: result.baselineParity || null,
            cacheKey: currentShared?.cacheKey || null,
            baseDesignFingerprint: currentShared?.baseDesignFingerprint || null,
            inputIdentity: winnerInputIdentity,
            electronicContext: electronicContextFromUi(liveElectronicRef.current),
            baselineCacheKey: winnerBaselineCacheKey,
            target: {
              p14TargetDb: currentShared?.authoritative?.requested?.selectedP14TargetDb
                ?? currentShared?.completedBassAuthority?.p14TargetDb
                ?? null,
              targetKey: null,
            },
            engineVersion: result.selection?.winner?.algorithmVersion || null,
            engineRevision: result.engineRevision || measuredRuntime?.engineRevision || null,
          },
          instances: subInstancesRef.current || [],
          seatingPositions,
          roomDims,
          leverDecisions: getOptimiserPlanAuthority(projectId, versionId)?.leverDecisions || {},
          calibrationDecision: calibrationApplication,
          decisionApplied: calibrationApplied,
          currentCrossover,
          rspAuthority,
        });
        const { actionability, actionablePlan: persistedPlan, runEvidence } = buildOptimiserResultForSave({
          plan: optimiserPlan,
          selection: result.selection,
          diagnostics: result.optimisationDiagnostics || null,
          identity: {
            projectId,
            versionId,
            designFingerprint: currentShared?.cacheKey || null,
            resultFingerprint: fingerprint,
            baselineParity: result.baselineParity || null,
            cacheKey: currentShared?.cacheKey || null,
            baseDesignFingerprint: currentShared?.baseDesignFingerprint || null,
            engineVersion: result.selection?.winner?.algorithmVersion || null,
            engineRevision: result.engineRevision || measuredRuntime?.engineRevision || null,
          },
          calibrationDecision: calibrationApplication,
          decisionApplied: calibrationApplied,
          runIdentity: activeRun,
        });
        recordRunTiming(projectId, versionId, RUN_TIMING.SAVE_STARTED);
        traceStage = "terminal-classification";
        runTerminalStatus = resolveCanonicalTerminalOutcome({
          actionability,
          calibrationDecision: calibrationApplication,
        });
        trace.terminalOutcome = runTerminalStatus;
        const evidence = persistedPlan || runEvidence;
        const record = evidence && {
          ...evidence,
          timings: buildPersistedRunTimings(getRunTimings(projectId, versionId)),
        };
        const completed = stampCompletion(record, { outcome: runTerminalStatus });
        if (!completed?.completion.complete) {
          recordIssue(traceStage, "Terminal selection reported failed or incomplete evidence.", runTerminalStatus);
          throw new Error("The optimiser did not return a complete result for this design.");
        }
        traceStage = "plan-save";
        saveTracedRecord(willApply ? record : completed);
        // SAVE_COMPLETED is recorded AFTER the durable save is acknowledged
        // (see waitForOptimiserPlanSave below), not from this in-memory write.
        return { fingerprint, persistedPlan, runEvidence, actionability, decision };
      };

      // ONE background recommendation publication against a single fingerprint.
      // Never throws into the run's try block — a refused publication is its own
      // diagnostic, recorded on the history row, never a run failure.
      const publishAdiRecommendationInBackground = (fingerprint, persistedPlan, runEvidence, decision) => {
        const finaliseHistory = (status, errorMsg) =>
          logRunHistory({ terminalStatus: runTerminalStatus, publicationStatus: status, publicationError: errorMsg || null }).catch(() => null);
        if (!fingerprint || !result?.recommendation) {
          finaliseHistory("published", null);
          return;
        }
        const recommendationForPublication = {
          ...result.recommendation,
          optimiserPlan: persistedPlan || runEvidence || undefined,
          publishedAdiDecision: decision?.recommendation ? {
            outcome: decision.outcome,
            intent: decision.intent,
            recommendation: {
              assessment: decision.recommendation.assessment || null,
              action: decision.recommendation.action || null,
              why: decision.recommendation.why || null,
              rp22Evidence: decision.recommendation.rp22Evidence || null,
              remainingLimitation: decision.recommendation.remainingLimitation || null,
            },
            leverAssessment: {
              appropriateLever: decision.leverAssessment?.appropriateLever || null,
            },
          } : null,
        };
        publishRecommendation(projectId, versionId, recommendationForPublication, fingerprint)
          .then((persisted) => {
            finaliseHistory(persisted ? "published" : "failed", persisted ? null : "The recommendation could not be published.");
          })
          .catch((pubError) => {
            finaliseHistory("failed", pubError?.message || "The recommendation could not be published.");
          });
      };

      // Apply one complete candidate-owned electronic configuration.
      traceStage="electronic-apply";
      const selection=result.selection;
      const baseline=selection.currentResult;
      const context=electronicContextFromUi(liveElectronicRef.current);
      const currentCrossover=liveElectronicRef.current.appState?.splConfig?.crossover;
      const candidates=[
        ...(selection.electronicCandidates||[]),
        selection.winner,selection.integrationRecommendation,selection.combinedResult,
        selection.calibrationResult,selection.gainResult,selection.phaseResult,
        ...(selection.calibrationDiagnostics?.options||[]).map(o=>o.canonical),
        ...(selection.gainDiagnostics?.options||[]).map(o=>o.canonical),
      ].filter(Boolean);
      const seen=new Set(), eligible=[], rejected=[];
      const pairs=mirrorPairs(context || {});
      for(const candidate of candidates){
        if(seen.has(candidate.candidateId))continue;
        seen.add(candidate.candidateId);
        const prepared=prepareElectronicCandidate({candidate,context,
          inputIdentity:result.inputIdentityAuthority,cacheKey:sharedRef.current?.cacheKey,currentCrossover,currentEffectiveCrossover:sharedRef.current.authoritative?.crossover});
        if(!prepared.ok){rejected.push(prepared.reason);continue;}
        if(!linkedSettings(prepared.instances,pairs)){rejected.push("Unverified asymmetric settings for mirrored subwoofers.");continue;}
        const valid=validateCandidateForRun(candidate,{seats:seatingPositions,
          sourceIds:context.instances.filter(s=>s.enabled!==false).map(s=>s.id),
          inputIdentity:result.inputIdentityAuthority});
        if(!valid.valid){rejected.push("Candidate confirmation is incomplete.");continue;}
        const decision=resolveCalibrationAutoApply({baseline,candidate:valid.result,
          objectives:selection.objectives,instances:context.instances,applyValidatedSimulation:true,
          crossoverChanged:stable(prepared.crossover)!==stable(currentCrossover)});
        // Preserve the canonical output/extension safety envelope.
        const safeOutput=candidate.p14AchievedDb>=baseline.p14AchievedDb-0.1 &&
          canonicalLevel(candidate.p14AchievedLevel)>=canonicalLevel(baseline.p14AchievedLevel) &&
          candidate.achievedP18Hz<=baseline.achievedP18Hz+0.1;
        if(decision.decision==="applied" && safeOutput && changedSettings(prepared.before,prepared).length){
          eligible.push({candidate:valid.result,prepared,decision});
        }
      }
      eligible.sort((a,b)=>a.candidate.achievedP20VariationDb-b.candidate.achievedP20VariationDb ||
        a.candidate.achievedP19VariationDb-b.candidate.achievedP19VariationDb);
      const chosen=eligible[0];
      const summary=buildAutoApplySummary(selection,subInstancesRef.current);
      const recommendations={
        subPositions:summary.hasPositions?summary.stageResults?.subPositions?.result:null,
        seating:summary.hasSeating?summary.stageResults?.seating?.result:null,addSubs:false,
      };
      // ── 1. SAVE PLAN — the terminal boundary ──
      const {
        fingerprint: planFingerprint,
        persistedPlan,
        runEvidence: planRunEvidence,
        actionability,
        decision: adiDecision,
      } = saveOptimiserPlanForTerminal(Boolean(chosen));

      // ── 1b. AWAIT DURABLE SAVE ACKNOWLEDGEMENT ──
      // The plan is in the in-memory authority; the autosave queue writes it to
      // ProjectVersion.design_state.optimiser_plan and acknowledges it. The run
      // is NOT terminal — and auto-apply / publication do NOT proceed — until the
      // exact runId is acknowledged from the version writer. The completed
      // evidence is retained if verification, admission or acknowledgement stops.
      try {
        // The plan is in the in-memory authority; the existing autosave writer
        // persists it into ProjectVersion.design_state and acknowledges the
        // exact run ID after the version write succeeds.
        const planSavedAt = await waitForOptimiserPlanSave(projectId, versionId, activeRun.runId);
        if (getLatestOptimiserRun(projectId, versionId)?.runId !== activeRun.runId) return;
        recordRunTiming(projectId, versionId, RUN_TIMING.SAVE_COMPLETED, { at: planSavedAt });
        trace.planSave = "acknowledged";
      } catch (saveAckError) {
        const failure = completedPlanFailure(saveAckError);
        trace.planSave = failure.status;
        recordIssue("plan-save", failure.message, failure.status);
        const saveFailReason = failure.message;
        const existingCompleted = getOptimiserPlanAuthority(projectId, versionId);
        if (existingCompleted && existingCompleted.run?.runId === activeRun.runId) {
          setOptimiserPlanAuthority(projectId, versionId, {
            ...existingCompleted,
            failure: {
              ...failure,
              publicationError: null,
              attempts: null,
              at: new Date().toISOString(),
              runId: activeRun.runId,
            },
          });
        }
        runTerminalStatus = "failed";
        trace.terminalOutcome = "failed";
        logRunHistory({
          terminalStatus: failure.status,
          publicationStatus: "not_attempted",
        }).catch(() => null);
        setWorkflowError(projectId, versionId,
          isEditingUnavailable(saveAckError) ? saveFailReason : "The completed ADI result has been retained. " + saveFailReason,
          "plan-save", failure.status);
        lastErrorPhaseRef.current = "plan-save";
        return;
      }

      // History is written by the publication outcome callback. It neither
      // gates the current result nor competes with an electronic save.
      if(chosen){
        // A saved preliminary decision can be recovered if application fails.
        // The completion identity is saved only after verified application.
        optimiserCompleted = true;
        phaseRef.current="applying";setApplying(projectId,versionId);
        const {prepared,candidate}=chosen;
        const receipt={
          schemaVersion:1,projectId,versionId,runId:activeRun.runId,candidateId:candidate.candidateId,
          inputIdentity:result.inputIdentityAuthority,baselineCacheKey:candidate.baselineCacheKey,
          physicalContext:physicalContext(context),before:prepared.before,
          confirmationCorrectability:candidate.confirmationCorrectability || null,
          integrationResponseBasis: candidate.responseBasis || (context.integrationContext ? "combined-lcr-sub" : "sub-only"),
          after:{instances:prepared.instances,crossover:prepared.crossover},
          beforeResult:comparisonReceipt(baseline),expectedResult:comparisonReceipt(candidate),
          beforeEffectiveTuning:clone(sharedRef.current.authoritative.sources.map(s=>({sourceId:s.id,...s.tuning}))),
          expectedEffectiveTuning:clone(candidate.appliedTuning.map(t=>({...t,phaseControlDeg:t.phaseControlDeg??t.phaseAdjust}))),
          beforeLevels:resultLevels(baseline),changes:changedSettings(prepared.before,prepared),
        };
        const verifiedReceipt = await performElectronicUpdate(receipt);
        calibrationApplied = true;
        const postApplyDesignFingerprint = sharedRef.current?.cacheKey || null;
        const postApplyResultFingerprint = sharedRef.current?.completedBassAuthority?.contract?.job?.resultFingerprint
          || sharedRef.current?.completedBassAuthority?.currentFingerprint || null;
        if (verifiedReceipt?.status !== "verified" || verifiedReceipt.runId !== activeRun.runId
            || !postApplyDesignFingerprint || verifiedReceipt.resultFingerprint !== postApplyDesignFingerprint
            || !postApplyResultFingerprint || !(persistedPlan || planRunEvidence)
            || getLatestOptimiserRun(projectId, versionId)?.runId !== activeRun.runId) {
          throw new Error("The verified electronic result no longer matches the current optimisation.");
        }
        if (sharedRef.current.targetKey === startingTarget) {
          reserveVerifiedRetryTuning(projectId, versionId, startingBase,
            sharedRef.current.baseDesignFingerprint, startingTarget);
        }
        const postApplyRecord = stampCompletion({
          ...(persistedPlan || planRunEvidence),
          savedAt: new Date().toISOString(),
          designFingerprint: postApplyDesignFingerprint,
          resultFingerprint: postApplyResultFingerprint,
          cacheKey: postApplyDesignFingerprint,
          decisionApplied: true,
          electronicApplyDecision: buildElectronicApplyDecision({
            chosen, receipt: verifiedReceipt || receipt, baseline, runId: activeRun.runId,
          }),
        }, { outcome: runTerminalStatus, electronicChangesApplied: true });
        saveTracedRecord(postApplyRecord);
        try {
          await waitForOptimiserPlanSave(projectId, versionId, activeRun.runId);
          if (getLatestOptimiserRun(projectId, versionId)?.runId !== activeRun.runId) return;
        } catch (error) {
          const failure = completedPlanFailure(error);
          const retained = getOptimiserPlanAuthority(projectId, versionId);
          if (retained?.run?.runId === activeRun.runId) {
            setOptimiserPlanAuthority(projectId, versionId, {
              ...retained,
              failure: { ...failure, at: new Date().toISOString(), runId: activeRun.runId },
            });
          }
          setWorkflowError(projectId, versionId, failure.message, "plan-save", failure.status);
          lastErrorPhaseRef.current = "plan-save";
          logRunHistory({ terminalStatus: failure.status, publicationStatus: "not_attempted" }).catch(() => null);
          return;
        }
        recordRunTiming(projectId, versionId, RUN_TIMING.USER_TERMINAL);
        const live = sharedRef.current;
        if (live?.cacheKey === postApplyDesignFingerprint && live?.completedBassAuthority?.contract?.job?.resultFingerprint === postApplyResultFingerprint) {
          completeAppliedAutomaticRun(projectId, versionId, startingBase, live.baseDesignFingerprint, startingTarget, {
            manual, receipt: verifiedReceipt, runId: activeRun.runId, currentFingerprint: live.cacheKey,
            resultFingerprint: postApplyResultFingerprint, currentTarget: live.targetKey,
          });
        }
        const keys = new Set(receipt.changes.map(r => r.label.split(" · ").pop()));
        setComplete(projectId,versionId,{phase:keys.has("Phase"),delay:keys.has("Delay"),
          gain:keys.has("Gain"),polarity:keys.has("Polarity"),calibration:null},recommendations,false);
        publishAdiRecommendationInBackground(postApplyDesignFingerprint,
          persistedPlan ? postApplyRecord : null, persistedPlan ? null : postApplyRecord, adiDecision);
      }else{
        optimiserCompleted = true;
        recordRunTiming(projectId, versionId, RUN_TIMING.USER_TERMINAL);
        const noBenefit=result.status==="complete" && !selection.winner && !rejected.length &&
          !(selection.evaluationIssues||[]).length;
        // ADI-ARCH-01: nothing electronic changed, so no electronic settings or
        // receipt are rewritten. The explicit completion identity is saved with
        // the canonical result (design_state.optimiser_plan) above, and the
        // displayed receipt is derived from that verified record.
        setComplete(projectId,versionId,{phase:false,delay:false,gain:false,calibration:null},recommendations,noBenefit);
        publishAdiRecommendationInBackground(planFingerprint,persistedPlan,planRunEvidence,adiDecision);
      }
    } catch (err) {
      const errorClass = err instanceof TypeError ? "TypeError"
        : err instanceof ReferenceError ? "ReferenceError" : "Error";
      const message = typeof err?.message === "string" ? err.message : "";
      // Allow only familiar JS runtime messages with identifier-shaped operands.
      const safeMessage = /^(?:[A-Za-z_$][\w$]{0,63} is (?:not defined|not a function)|Cannot read properties of (?:null|undefined) \(reading '[\w$]{1,64}'\))$/.test(message)
        ? message : "Unexpected exception.";
      recordIssue(traceStage, errorClass + ": " + safeMessage, "exception");
      const reason = err?.message || "Optimisation failed.";
      // Record verify diagnostics (expected/actual identities, mismatch type)
      // in the terminal trace so the true failure cause is observable. The
      // firstIssue is preserved (never overwritten); diagnostics are separate.
      if (verifyDiagnosticsRef.current) {
        trace.verifyDiagnostics = verifyDiagnosticsRef.current;
      }
      if (restoringDiagnosticsRef.current) {
        trace.restoringDiagnostics = restoringDiagnosticsRef.current;
      }
      if (optimiserCompleted) {
        // FAILURE CLASSIFICATION BY PHASE: the optimiser completed and its plan
        // is saved. The error is from a LATER lifecycle event, and its label must
        // match the phase it occurred in. A tuning/apply exception is NOT a bass
        // publication failure. A target-cache HTTP 500 is neither. Do NOT
        // overwrite the completed plan with failure evidence.
        const phase = phaseRef.current;
        let userMessage;
        if (phase === "history") {
          userMessage = "The optimisation completed, but the run history could not be written. The saved plan is intact.";
        } else if (phase === "applying") {
          userMessage = "The optimisation completed, but the calibration could not be applied. The saved decision remains unapplied.";
        } else if (phase === "recalculating") {
          userMessage = "The plan is saved. Recalculation or verification did not finish. Retry the update.";
        } else if (phase === "publishing") {
          userMessage = "The plan is saved. Retry publication of the updated bass result.";
        } else {
          userMessage = "The optimisation completed, but a post-engine step could not complete. The saved plan is intact.";
        }
        logRunHistory({
          terminalStatus: runTerminalStatus,
          publicationStatus: "failed",
          publicationError: reason,
        }).catch(() => null);
        setWorkflowError(projectId, versionId, userMessage, phase);
        // Record the failure phase so the targeted Retry handler can
        // distinguish a post-apply recalculation/publication failure (which
        // should retry only the calculation) from a genuine optimiser failure
        // (which should reset). Cleared on successful recovery. Stored in the
        // durable workflow store too, so it survives component unmount: a
        // post-apply error then navigate-away/back resets the component-local
        // ref to null and would otherwise fall back to handleReset, recreating
        // the defect.
        lastErrorPhaseRef.current = phase;
      } else {
        // ── GENUINE OPTIMISER FAILURE (before completion) ──
        // A genuinely failed re-test still carries its runId in the saved
        // incomplete/failure evidence and history — never a null runId.
        saveRunFailure(reason);
        logRunHistory({
          terminalStatus: "failed",
          publicationStatus: "not_attempted",
          publicationError: reason,
        });
        setWorkflowError(projectId, versionId, err.message);
        lastErrorPhaseRef.current = null;
      }
    } finally {
      if (automaticSearch.current?.runId === activeRun.runId) automaticSearch.current = null;
      console.info("[Bass ADI terminal trace]", JSON.stringify(trace));
      runningRef.current = false;
      phaseRef.current = "idle";
    }
  }, [projectId, versionId, shared, subwooferInstances, roomDims, seatingPositions,
      frontSubsCfg, rearSubsCfg, resolvedAmplifierPowerPerSubW, commitInstances, hasCanonicalInstances,
      appState, bassActionDisabled]);

  const handleCancel = useCallback(() => {
    phaseRef.current = "cancelled";
    declineAutomaticElectronicRuns(projectId, versionId);
    requestCancel(projectId, versionId);
    cancelBassHeavyAction(projectId, versionId, "Optimise & Calculate cancelled");
    // Also cancel the background controller's active worker
    if (typeof sharedRef.current?.onCancel === "function") {
      sharedRef.current.onCancel();
    }
    setCancelled(projectId, versionId);
    runningRef.current = false;
  }, [projectId, versionId]);

  const handleReset = useCallback(() => {
    resetWorkflow(projectId, versionId);
    resetImproveBassV2(projectId, versionId);
    adiDecisionRef.current = null;
    lastErrorPhaseRef.current = null;
    if (typeof sharedRef.current?.onClearTerminal === "function") {
      sharedRef.current.onClearTerminal();
    }
  }, [projectId, versionId]);

  // ── Targeted recovery Retry for post-apply recalculation failures ──
  // When a completed optimisation's electronic apply succeeds but the
  // recalculation/publication of the resulting bass authority fails, the
  // saved plan and the actual (possibly restored) settings are intact.
  // Retry must NOT re-run the optimiser or auto-apply anything: it retries
  // only the calculation and publication for the CURRENT pinned design and
  // settings, and marks success only when the authoritative published
  // P14/P18/P19/P20 result matches the exact current design identity.
  // The saved plan, recommendation evidence, and run history are never
  // mutated. If the settings were restored (not applied), the published
  // result reflects the restored baseline — the results panel already
  // distinguishes "available for review" from "applied", so recovery says
  // nothing about a candidate being applied.
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const handleRecoveryRetry = useCallback(async () => {
    if (readOnly) return;
    // Resolve the failure phase from the component-local ref OR the durable
    // workflow store. A post-apply error then navigate-away/back resets the
    // component-local ref to null; the durable store's failurePhase (written
    // with setWorkflowError) survives the unmount so Retry still routes to the
    // recovery orchestrator instead of falling back to handleReset.
    const phase = resolveRecoveryFailurePhase(workflowState, lastErrorPhaseRef.current);
    const completed = getOptimiserPlanAuthority(projectId, versionId);
    if (phase === "plan-save" || isPlanPersistenceFailure(completed?.failure?.status)) {
      if (recoveryBusy) return;
      setRecoveryBusy(true);
      const originalError = completed?.failure?.message || workflowState.error;
      try {
        if (!completed?.run?.runId) {
          throw Object.assign(new Error("The completed plan has no run identity. Re-run the Optimisation Plan."),
            { persistenceOutcome: OUTCOME.ADMISSION_DENIED });
        }
        // Do NOT unconditionally clear the failure flag, and do NOT infer
        // identity from the bass cache key. The existing exact-result
        // verification path (waitForOptimiserPlanSave → saveCompletedPlan) reads
        // the authoritative version, verifies the exact run
        // (sameCompletedPlan), and — inside writePlan — checks the stored
        // engineering identity via checkPlanDesignCompatibility. The save
        // owner's landed-recovery branch clears a stale plan_save_blocked
        // failure in-memory only when that authoritative read proves the plan
        // landed with matching engineering identity, editing is authorised,
        // and no conflicting write is pending. A denied admission (403 /
        // RECOVERY_REQUIRED) throws here and the failure is retained below.
        globalThis.__sp11?.("final-plan");
  await waitForOptimiserPlanSave(projectId, versionId, completed.run.runId);
        // After a proven save (reused-landed or written), clear a stale
        // plan_save_blocked failure conditionally — only for THIS run, and only
        // when the save path verified it. The owner's landed-recovery already
        // cleared the reuse case; this covers a fresh write that landed the
        // plan while the in-memory authority still carried the stale failure.
        const after = getOptimiserPlanAuthority(projectId, versionId);
        if (after?.run?.runId === completed.run.runId
            && after.failure?.status === OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED) {
          setOptimiserPlanAuthority(projectId, versionId, {
            ...after,
            failure: null,
            saveRecovery: {
              at: new Date().toISOString(),
              runId: after.run?.runId || null,
              via: "plan_save_retry",
              verifiedBy: ["waitForOptimiserPlanSave"],
            },
            terminalTrace: { ...(after.terminalTrace || null), planSave: "acknowledged" },
          });
        }
        // Recovery ends at a verified saved plan. Recommendations remain for
        // review; no search, electronic Apply or bass publication is invoked.
        setRecoveryComplete(projectId, versionId, originalError);
        lastErrorPhaseRef.current = null;
      } catch (error) {
        if (completed) setOptimiserPlanAuthority(projectId, versionId, {
          ...completed,
          failure:{...completed.failure, ...completedPlanFailure(error), originalError},
        });
        setWorkflowError(projectId, versionId, "The completed plan is retained. " + error.message,
          "plan-save", completedPlanFailure(error).status);
        lastErrorPhaseRef.current = "plan-save";
      } finally { setRecoveryBusy(false); }
      return;
    }
    if (phase !== "recalculating" && phase !== "publishing") {
      // Not a post-apply recalculation failure — fall back to the existing reset.
      handleReset();
      return;
    }
    if (recoveryBusy) return;
    setRecoveryBusy(true);
    phaseRef.current = "recalculating";
    setRecalculating(projectId, versionId);
    const originalError = workflowState.error || null;
    try {
      const result = await attemptRecoveryRetry({
        lastErrorPhase: phase,
        sharedRef,
        phaseRef,
        readLiveIdentity: () => {
          const live = liveElectronicRef.current;
          if (!live) return null;
          // Physical-context signature from electronicContextFromUi(live) via
          // physicalContext: catches a geometry/seating/RSP edit that changed
          // the physical design before the bass owner's cacheKey recomputed,
          // so an old result cannot be accepted after such an edit.
          let physicalContextSignature = null;
          try {
            const ctx = electronicContextFromUi(live);
            physicalContextSignature = ctx ? stable(physicalContext(ctx)) : null;
          } catch { physicalContextSignature = null; }
          return {
            projectId: live.projectId || null,
            versionId: live.versionId || null,
            settingsSignature: stable({ instances: live.subwooferInstances, crossover: live.appState?.splConfig?.crossover }),
            physicalContextSignature,
          };
        },
        // The shared authoritative bass context must have ingested the CURRENT
        // live electronic settings before any reuse or dispatch: a live settings
        // signature plus a lagging cacheKey does not prove they correspond.
        // The shared authoritative bass context must have ingested the CURRENT
        // live electronic settings before any reuse or dispatch: a live settings
        // signature plus a lagging cacheKey does not prove they correspond. The
        // authoritative context stores EFFECTIVE sources (raw delay + auto-align)
        // and a NORMALISED crossover, so the expected values are derived from the
        // canonical live instances/settings using the SAME authoritative
        // derivation the bass hook uses — never a raw-vs-effective comparison,
        // which would falsely refuse an ordinary auto-aligned restored baseline.
        authoritativeElectronicsMatchLive: () => authoritativeElectronicsMatchLive(sharedRef.current, liveElectronicRef.current),
      });
      if (result.action === "success") {
        // Merge-only recovery complete: preserves autoApplied, recommendations
        // and noImprovementsFound from the original run. Never resets. The
        // original error is recorded in recoveryHistory for diagnostics.
        setRecoveryComplete(projectId, versionId, originalError);
        lastErrorPhaseRef.current = null;
      } else if (result.action === "failed") {
        // Preserve the original error and append failure diagnostics to
        // recoveryHistory — a failed recovery attempt is traceable too, not
        // only a successful one. Never resets autoApplied/recommendations.
        appendRecoveryFailure(projectId, versionId, {
          originalError,
          failureReason: result.reason,
          diagnostics: {
            pinned: result.pinned || null,
            outcome: result.outcome || null,
            actualCacheKey: result.actualCacheKey || null,
            actualIdentity: result.actualIdentity || null,
            actualSettingsSignature: result.actualSettingsSignature || null,
          },
        });
      }
    } catch (err) {
      // An exception from the recovery orchestrator itself is a traceable
      // failure too: append it to recoveryHistory with the original error so
      // it is never lost, alongside the user-facing message.
      appendRecoveryFailure(projectId, versionId, {
        originalError,
        failureReason: err?.message || "Recovery failed. The saved plan is intact; settings are unchanged.",
        diagnostics: { exception: true },
      });

    } finally {
      setRecoveryBusy(false);
      phaseRef.current = "idle";
    }
  }, [projectId, versionId, recoveryBusy, handleReset, workflowState.error, workflowState.failurePhase, readOnly]);

  // ── Timeout Retry routing ──
  // A timeout after the optimiser completed (post-apply recalculation/
  // publication phase recorded in lastErrorPhaseRef) must retry only the
  // calculation/publication via the recovery handler, never reset — the saved
  // plan and (possibly restored) settings are intact. A non-post-apply timeout
  // (an initial calculation timeout with no applied plan) keeps the existing
  // reset semantics.
  const handleTimeoutRetry = useCallback(() => {
    const phase = resolveRecoveryFailurePhase(workflowState, lastErrorPhaseRef.current);
    if (phase === "plan-save" || phase === "recalculating" || phase === "publishing" ||
        isPlanPersistenceFailure(getOptimiserPlanAuthority(projectId, versionId)?.failure?.status)) {
      handleRecoveryRetry();
    } else {
      handleReset();
    }
  }, [handleRecoveryRetry, handleReset, workflowState.failurePhase, projectId, versionId]);

  // Update Bass Performance — resets any terminal state from a previous
  // cancelled/failed run, then starts the full optimise-and-calculate
  // workflow. The previous published result remains visible until the
  // new calculation completes and publishes atomically.
  // Calculate / Recalculate Bass Results: calculates the CURRENT design only.
  // No optimisation, no applied settings. ADI is a separate designer action.
  const handleCalculateOnly = useCallback(() => {
    if (bassActionDisabled || !hasCanonicalInstances) return;
    handleReset();
    setTimeout(() => {
      if (typeof sharedRef.current?.onCalculate === "function") sharedRef.current.onCalculate();
    }, 50);
  }, [handleReset, bassActionDisabled, hasCanonicalInstances]);


  // Expose a recalculate function via registerRecalculate so the compact
  // Recalculate control in the Performance header can trigger the full
  // optimise-and-calculate workflow without duplicating orchestration logic.
  const handleStartRef = useRef(handleStart);
  const handleResetRef = useRef(handleReset);
  handleStartRef.current = handleStart;
  handleResetRef.current = handleReset;

  // ADI Stage B — the optimised prediction is the ordinary result. Once the
  // selected objective's result is current for a design calculated in this
  // session, the SAME calibration-only workflow the button starts runs once,
  // unprompted. It cannot move subwoofers, seating, RSP, loudspeakers, products
  // or priorities; physical changes remain approval-gated recommendations.
  const userQuiet = useUserQuiet();
  const { engineeringMode } = useEngineeringMode();
  const dragActive = useIsDragActive();
  const autoElectronicTimerRef = useRef(null);
  // The saved ADI result for THIS design, read before the automatic decision:
  // a saved design whose optimisation was never completed (none saved, or the
  // saved one belongs to an earlier design) completes it automatically. A saved
  // result still waiting to be restored from the published bass result is not
  // "missing".
  const planView = useOptimiserPlanView({
    projectId,
    versionId,
    completedBassAuthority: shared?.completedBassAuthority,
    currentDesignFingerprint: shared?.cacheKey || null,
    instances: subwooferInstances,
    seatingPositions,
  });
  const planStatus = planView?.status || null;
  const planSuperseded = planView?.superseded === true;
  const showResultsPanel = !planSuperseded && planStatus
    && ![OPTIMISER_PLAN_STATUS.ABSENT, OPTIMISER_PLAN_STATUS.STALE, OPTIMISER_PLAN_STATUS.UNSUPPORTED].includes(planStatus);
  const planStale = planStatus === OPTIMISER_PLAN_STATUS.STALE;
  const electronicMissing = planStatus === OPTIMISER_PLAN_STATUS.ABSENT
    ? !readPublishedOptimiserPlan(shared?.completedBassAuthority)
    : !showResultsPanel || planStale;
  const retained = retainedAssessment(savedJointPlan, {
    projectId, versionId, shared, receipt: appState?.splConfig?.bassAdiReceipt,
    superseded: planSuperseded || !!(latestJointRun?.runId && savedJointPlan?.run?.runId !== latestJointRun.runId)
      || adiIntegrationNeedsReview(appState?.splConfig?.bassAdiReceipt, shared?.authoritative?.integrationIdentity),
  });
  const autoElectronicDecision = decideAutomaticElectronicRun({
    retained,
    projectId, versionId, shared, readOnly, bassActionDisabled, hasCanonicalInstances,
    workflowBusy: isBusy || runningRef.current, recoveryBusy,
    v2Busy: hasActiveJob || planRunStatus === "running",
    heavyActionRunning: heavyAction?.status === "requested" || heavyAction?.status === "running",
    stage2Updating,
    userQuiet, isDragging: dragActive, electronicMissing,
    editingAvailable: getSaveMode(projectId) !== "blocked",
  });
  const checkedRun = useRef(null);
  useEffect(() => {
    if (autoElectronicDecision.reason !== "verify_retained_plan" || !savedJointPlan || runningRef.current) return;
    const id = savedJointPlan.run.runId;
    if (checkedRun.current === id) return;
    const stillCurrent = () => !runningRef.current && sharedRef.current?.scopeId === projectId
      && sharedRef.current?.versionId === versionId && sharedRef.current?.cacheKey === savedJointPlan.designFingerprint
      && getOptimiserPlanAuthority(projectId, versionId) === savedJointPlan
      && getLatestOptimiserRun(projectId, versionId)?.runId === id;
    if (!stillCurrent()) return;
    checkedRun.current = id;
    withElectronicPersistence(projectId, versionId, () => false, {
      saveCompletedPlan: savedJointPlan, verifyRetainedPlan: stillCurrent,
    }).then(ok => {
      if (ok && getOptimiserPlanAuthority(projectId, versionId)?.run?.runId === id &&
          getOptimiseWorkflowState(projectId, versionId)?.failurePhase === "plan-save") {
        setRecoveryComplete(projectId, versionId, savedJointPlan.failure.message);
        lastErrorPhaseRef.current = null;
      }
    }).catch(() => { /* Retain the original failure and the existing save-only retry. */ });
  }, [autoElectronicDecision.reason, projectId, versionId, savedJointPlan, latestJointRun?.runId]);
  // The claim is two-phase: it is "completed" only when the workflow itself
  // reaches its complete outcome. An unmount before the start, an interruption
  // or an error releases it, so the optimisation is never permanently skipped;
  // a designer Cancel declines it; an in-flight claim blocks duplicate work.
  const autoPendingRef = useRef(null); // { projectId, versionId, key } while the start timer is pending
  const startElectronicRun = useCallback((key, retryCancelled = false) => {
    if (!claimAutomaticElectronicRun(projectId, versionId, key, { retryCancelled })) return;
    handleResetRef.current();
    autoPendingRef.current = { projectId, versionId, key };
    autoElectronicTimerRef.current = setTimeout(async () => {
      autoElectronicTimerRef.current = null;
      autoPendingRef.current = null;
      try {
        await handleStartRef.current();
      } finally {
        const finalState = getOptimiseWorkflowState(projectId, versionId);
        if (finalState?.status === "complete") {
          completeAutomaticElectronicRun(projectId, versionId, key);
        } else if (finalState?.failureKind === OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED) {
          // Completed, but editing authority refused the save: retained, never repeated by itself.
          holdAutomaticElectronicRunForEditing(projectId, versionId, key);
        } else {
          releaseAutomaticElectronicRun(projectId, versionId, key);
        }
      }
    }, 50);
  }, [projectId, versionId]);
  useEffect(() => {
    if (window.__sp11Setup!==projectId && autoElectronicDecision.run) startElectronicRun(autoElectronicDecision.key);
  }, [autoElectronicDecision.run, autoElectronicDecision.key, startElectronicRun]);
  useEffect(() => () => {
    clearTimeout(autoElectronicTimerRef.current);
    const pending = autoPendingRef.current;
    if (pending) releaseAutomaticElectronicRun(pending.projectId, pending.versionId, pending.key);
  }, []);

  // ONE calibration apply action, shared by every surface that offers it: the
  // registered header control and the "Re-optimise Bass Calibration" action on
  // the ADI journey card. It clears the previous run's terminal state and starts
  // the full workflow — the only path that can auto-apply safe calibration,
  // recalculate P14/P18/P19/P20 from the applied state and republish the
  // authority. Nothing here decides what may be applied: that is the calibration
  // decision's own job.
  const runCalibrationAutoApply = useCallback(() => {
    if (recoveryBusy || readOnly) return;
    const plan = getOptimiserPlanAuthority(projectId, versionId);
    const phase = resolveRecoveryFailurePhase(workflowState, lastErrorPhaseRef.current);
    const planSaveFailed = phase === "plan-save" || isPlanPersistenceFailure(plan?.failure?.status);
    if (planSaveFailed && !isPreviousDesignPlan(plan, sharedRef.current?.cacheKey)) {
      void handleRecoveryRetry();
      return;
    }
    if (bassActionDisabled || !hasCanonicalInstances) return;
    handleResetRef.current();
    setTimeout(() => handleStartRef.current({ manual: true }), 50);
  }, [projectId, versionId, handleRecoveryRetry, recoveryBusy, workflowState.failurePhase,
    bassActionDisabled, hasCanonicalInstances, readOnly]);

  // Explicit fresh ADI run on the unchanged design — the existing fresh-run
  // workflow (reset terminal state, then start). Distinct from Retry: it does
  // not re-attempt the failed save and never auto-applies the retained plan's
  // evidence. The retained plan stays in the authority and run history until a
  // new run completes and supersedes it. Available without altering a design
  // input or discarding retained evidence.
  const handleRunFreshAdi = useCallback(() => {
    if (recoveryBusy || readOnly) return;
    if (bassActionDisabled || !hasCanonicalInstances) return;
    handleResetRef.current();
    setTimeout(() => handleStartRef.current({ manual: true }), 50);
  }, [recoveryBusy, readOnly, bassActionDisabled, hasCanonicalInstances]);

  useEffect(() => {
    if (!registerRecalculate) return;
    registerRecalculate(handleCalculateOnly);
    return () => registerRecalculate(null);
  }, [registerRecalculate, handleCalculateOnly]);

  // A physical Apply commits room state first. Wait until React has produced
  // the new calculation fingerprint, then calculate that exact design. Calling
  // the render-captured handler immediately queues the previous fingerprint and
  // leaves the newly applied design permanently stale.
  //
  // VERIFICATION: after triggering the recalculation, wait for the completed
  // bass publication and return the resulting design fingerprint plus the
  // verified P19/P20 levels. The caller (useLeverApplyActions) records these
  // on the plan's appliedLeverRecords so the panel can show the actual RP22
  // improvement and so the plan is not treated as stale. If the recalculation
  // fails or is cancelled, returns { action: "incomplete" } so the caller can
  // mark the apply as "applied but verification incomplete".
  const handlePhysicalRecalculate = useCallback(async ({ previousCacheKey = null } = {}) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      await sleep(SLEEP_MS);
      const live = sharedRef.current;
      const fingerprintAdvanced = !previousCacheKey
        || (!!live?.cacheKey && live.cacheKey !== previousCacheKey);
      if (fingerprintAdvanced && live?.canCalculate === true && typeof live?.onCalculate === "function") {
        live.onCalculate();
        // Wait for the completed bass publication so the caller can verify
        // the resulting P19/P20 levels against the applied change.
        try {
          const published = await waitForCurrentPublication(sharedRef, phaseRef);
          if (!published) return { action: "incomplete", reason: "recalculation-cancelled" };
        } catch (err) {
          return { action: "incomplete", reason: err?.message || "recalculation-failed" };
        }
        const state = sharedRef.current;
        const authority = extractAuthorityForComparison(state.completedBassAuthority);
        const levels = authority ? {
          p19Level: authority.achievedP19Level,
          p19VariationDb: authority.achievedP19VariationDb,
          p20Level: authority.achievedP20Level,
          p20VariationDb: authority.achievedP20VariationDb,
          p14Level: authority.p14AchievedLevel,
          p14Db: authority.p14AchievedDb,
        } : null;
        return { action: "verified", fingerprint: state.cacheKey, levels };
      }
    }
    return { action: "blocked", reason: "applied-design-fingerprint-not-ready" };
  }, []);

  // ── Persistent ADI results panel ──
  // Reads the saved optimiser plan evidence (the SAME authority every other
  // surface reads) and the existing lever apply/undo handlers. The panel is
  // shown after a run completes, in place of the live checklist, and stays
  // visible until a new run replaces it or the design invalidates the plan.
  const { handleApplyLever, handleUndoLever, leverApplyBusy } = useLeverApplyActions({
    commitInstances,
    commitSeating,
    currentInstances: subwooferInstances,
    seatingPositions,
    appState,
    onRecalculate: handlePhysicalRecalculate,
    shared,
    planRunId: planView?.run?.runId || null,
    latestRunId: latestJointRun?.runId || null,
    runIdentityStatus: planView?.runIdentityStatus || "pending",
    projectId,
    versionId,
  });

  // ── Render ──
  const status = workflowState.status;
  const isError = status === "error";
  // The analysis completed; only the save awaits editing control. Calm, not a failure.
  const awaitingSave = isError && workflowState.failurePhase === "plan-save"
    && workflowState.failureKind === OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED;
  const missingUnassessableBaseline = isError && workflowState.failurePhase !== "plan-save"
    && workflowState.error === BASELINE_PARITY_COPY.MISSING_MESSAGE
    && !isCalculating && shared?.bassLifecycleState === "complete"
    && hasCurrentUnassessedResponse(shared?.completedBassAuthority);
  const previousDesignSaveFailed = isPreviousDesignPlan(savedJointPlan, shared?.cacheKey)
    && (workflowState.failurePhase === "plan-save" || isPlanPersistenceFailure(savedJointPlan?.failure?.status));
  const electronicKey = buildAutomaticElectronicKey(shared?.baseDesignFingerprint, shared?.targetKey);
  const electronicRecord = getAutomaticElectronicRunRecord(projectId, versionId, electronicKey);
  const deliberatelyCancelled = electronicRecord?.state === "declined";
  const isCancelledState = status === "cancelled" || deliberatelyCancelled;
  // A cancelled repeat does not remove the earlier exact saved result.
  // Keep its settings visible without exposing actions from the old run.
  const savedAfterCancel = isCancelledState && retained === "saved" && !planStale
    && shared?.hasCurrentResult && showResultsPanel;
  const isComplete = status === "complete";
  const failureDisplay = assessmentFailureStatus(workflowState, isTimedOut);
  // ADI workflow is actively running (or wrapping up) when the workflow store
  // is in an active phase. This is the ONLY signal that decides whether the
  // single "Run ADI Bass Optimiser" button is replaced by the progress checklist
  // — never hasCurrentResult or the stale lifecycle state. A completed run
  // returns to the button.
  const adiWorkflowRunning = isCalculating;
  // ADI Stage E: whether the automatic optimisation will not run again by itself
  // (declined by the designer, or out of attempts).
  const electronicRecovery = electronicRecoveryNeeded({
    record: electronicRecord,
    maxAttempts: AUTOMATIC_ELECTRONIC_MAX_ATTEMPTS,
  });
  const retainedResult = canRetainApplicableResult(savedJointPlan, {
    projectId, versionId, currentDesignFingerprint: shared?.cacheKey || null,
  }) && savedJointPlan?.run?.runId !== latestJointRun?.runId;

  // ── Build the stage display ──
  // Computed while the run is busy AND after completion, so the cumulative
  // checklist keeps showing each stage's outcome once the run ends.
  // NOTE: isComplete must be declared above this useMemo — it is read inside
  // the factory and the dependency array, so a declaration placed below would
  // be in the temporal dead zone and throw on first render.
  const stageDisplay = React.useMemo(() => {
    if (!isBusy && !isComplete) return null;
    return buildStageDisplay(v2State);
  }, [v2State, isBusy, isComplete]);

  useEffect(() => {
    // Expected stops (superseded by a newer design, baseline not yet current)
    // are part of the automatic programme and are never System Health failures.
    if (isError && isExpectedOptimiserStop(workflowState?.failureKind)) return;
    // The analysis completed; only the save was refused because editing control
    // is not held. Not a calculation failure, so not a System Health failure.
    if (isError && workflowState?.failurePhase === "plan-save"
        && workflowState?.failureKind === OPTIMISER_FAILURE_STATUS.PLAN_SAVE_BLOCKED) return;
    if (isError || isTimedOut) reportClientFailure({code:'ADI_OPTIMISATION_FAILED',operation:failureDisplay.operation,
      projectId,versionId,detail:workflowState?.error || (isTimedOut ? 'ADI timed out.' : 'ADI optimisation failed.')});
  }, [failureDisplay.operation,isError,isTimedOut,projectId,versionId,workflowState?.error,workflowState?.failureKind,workflowState?.failurePhase]);

  return (
    <div className="space-y-3">
      {window.parent!==window && location.hostname==="preview--sound-proof-cinema-designer.base44.app" && projectId==="6b1eb2c6945f6dcddaaa5d2b" && versionId==="6b1eb2dc8759101cc09e8517" && !readOnly && !adiWorkflowRunning && subwooferInstances?.length===4 && subwooferInstances.every((s,i)=>s.model?.toLowerCase()===(i<2?"sub3-12":"sub2-12")) && <button type="button" onClick={()=>{
  window.__sp11Setup=projectId;globalThis.__sp11?.("action");commitInstances(subwooferInstances.map(({phaseControlDeg,tuningSource,appliedV2Provenance,...s})=>({...s,delayMs:0,gainDb:0,polarity:1})));
  appState.updateGlobalSpl({crossover:{"frequencyHz":90,"speakerHpSlopeDbPerOct":24,"subwooferLpSlopeDbPerOct":24,"linkFrequencies":true,"subwooferFrequencyHz":90},bassAdiReceipt:null});
}}>Internal fixture · reset for publication check</button>}
      {window.parent!==window && location.hostname==="preview--sound-proof-cinema-designer.base44.app" && projectId==="6b1eb2c6945f6dcddaaa5d2b" && versionId==="6b1eb2dc8759101cc09e8517" && window.__sp11Setup===projectId && !adiWorkflowRunning && !readOnly && <button type="button" disabled={bassActionDisabled} onClick={runCalibrationAutoApply}>Internal fixture · manual ADI</button>}
      {window.parent!==window && location.hostname==="preview--sound-proof-cinema-designer.base44.app" && projectId==="6b1eb2c6945f6dcddaaa5d2b" && versionId==="6b1eb2dc8759101cc09e8517" && window.__sp11Setup===projectId && !adiWorkflowRunning && !readOnly && <button type="button" disabled={bassActionDisabled} onClick={()=>{window.__sp11Compare=true;runCalibrationAutoApply()}}>Internal fixture · ADI with placement comparison</button>}
      {adiIntegrationNeedsReview(appState?.splConfig?.bassAdiReceipt, shared?.authoritative?.integrationIdentity) && !adiWorkflowRunning && (
        <p className="rounded-lg border border-[#E5E5E5] bg-[#F8F8F8] p-3 text-[12px] text-[#3E4349]" role="status">
          Speaker or crossover settings have changed since ADI checked their integration.
          Run ADI again to review the integration. Your subwoofer assessment remains available.
        </p>
      )}

      {/* ── Run ADI Bass Optimiser / progress ──
           Presentation only, driven by the ADI WORKFLOW state — never by
           hasCurrentResult or the stale lifecycle state:
             • idle (or after a completed run) → one prominent button only;
             • running → the progress checklist replaces the button;
             • error/cancelled/timed-out → the dedicated state blocks below.
           No "What ADI did" heading, explanatory text, "Run ADI again" link or
           technical diagnostics are rendered from this section. Saved
           optimisation evidence and recommendations remain in their own
           existing result areas; nothing is deleted or altered. */}
      {/* State 1 — ADI has not yet run (no current result, design not stale):
           single dark-green button, no explanatory message. */}
      {/* ADI Stage E — the optimisation is automatic, for new and saved designs
           alike. In ordinary use no routine run button is shown for either state
           (no plan yet, or the design changed since the plan): the discreet
           Retry Assessment link below appears only when the automatic run will
           not run again by itself (declined by the designer, or out of
           attempts). Engineering Mode keeps the manual diagnostic buttons. */}
      {!adiWorkflowRunning && !isError && !isCancelledState && !isTimedOut && !readOnly && (!showResultsPanel || planStale) && (
        engineeringMode ? (
          <button
            type="button"
            onClick={runCalibrationAutoApply}
            disabled={bassActionDisabled}
            className="w-full rounded-lg bg-[#213428] px-4 py-3 text-[13px] font-semibold text-white transition-opacity hover:bg-[#3E4349] disabled:cursor-not-allowed disabled:opacity-45 flex items-center justify-center gap-2"
          >
            <Sparkles className="h-4 w-4" />
            {planStale ? "Recheck Bass Performance" : "Run ADI Bass Optimisation"}
          </button>
        ) : electronicRecovery ? (
          <AdiAssessmentRetryLink
            label={RETRY_ASSESSMENT_LABEL}
            onClick={runCalibrationAutoApply}
            disabled={bassActionDisabled}
          />
        ) : null
      )}

      {!adiWorkflowRunning && (!isCancelledState || savedAfterCancel) && showResultsPanel && (retainedResult || (!isError && !isTimedOut)) && (
        <AdiOptimiserResults
          previousAssessment={previousResultOnly(retainedResult, isError, isTimedOut)}
          planView={planView}
          terminalChanges={verifiedElectronicChanges(savedJointPlan, appState?.splConfig?.bassAdiReceipt, {
            projectId, versionId, currentDesignFingerprint: shared?.cacheKey || null,
          })}
          completionReceipt={deriveNoChangeReceipt(savedJointPlan, {
            projectId, versionId, currentDesignFingerprint: shared?.cacheKey || null,
          })}
          projectId={projectId}
          versionId={versionId}
          currentDesignFingerprint={shared?.cacheKey || null}
          onRunAgain={readOnly || isCancelledState ? null : runCalibrationAutoApply}
          runAgainLabel={recoveryBusy ? "Retrying save…" : isPlanPersistenceFailure(savedJointPlan?.failure?.status) ? "Save ADI Result" : undefined}
          saveBusy={recoveryBusy}
          readOnly={readOnly || isCancelledState}
          handleApplyLever={readOnly || isCancelledState ? null : handleApplyLever}
          handleUndoLever={readOnly || isCancelledState ? null : handleUndoLever}
          leverApplyBusy={leverApplyBusy}
          isRunning={false}
        />
      )}

      {/* During a run: a meaningful current-stage heading and a cumulative
           stage checklist in execution order with per-stage outcomes. Pure
           presentation — the new component reads the V2 store stage verdicts,
           the workflow status and the saved receipt; it changes no
           calculation, acceptance rule or saved data. Rendered ONLY while the
           workflow is running, so a completed run returns to the button. */}
      {adiWorkflowRunning && (
        <AdiOptimiserProgress
          v2State={v2State}
          workflowPhase={status}
          stageDisplay={stageDisplay}
          calculationPhaseLabel={shared?.calculationPhaseLabel}
          isCalculating={isCalculating}
          isComplete={false}
          receipt={appState?.splConfig?.bassAdiReceipt}
          recommendations={workflowState.recommendations}
          autoApplied={workflowState.autoApplied}
        />
      )}

      {/* Cancel — visibility governed solely by bassCalculationLifecycle */}
      {canCancel && !readOnly && (
        <button
          type="button"
          onClick={handleCancel}
          className="text-[11px] text-[#625143] hover:text-[#1B1A1A] underline underline-offset-2"
        >
          Cancel
        </button>
      )}



      {/* The "What ADI did" panel (heading, "Run ADI again" link, explanatory
          text, technical diagnostics) is no longer rendered from this section.
          Saved optimisation evidence and recommendations remain in their own
          existing result areas elsewhere in the Room Designer; nothing here is
          deleted or altered. */}

      {/* ── Error state ── */}
      {missingUnassessableBaseline && (
        <p className="text-[12px] text-[#625143]">Electronic optimisation needs an assessable response. Review the system or output target before retrying.</p>
      )}
      {isError && !missingUnassessableBaseline && (
        <div className={awaitingSave ? "rounded-md border border-[#C1B6AD] bg-[#F1F0EE] p-3" : "rounded-md border border-red-200 bg-red-50 p-3"}>
          <div className="flex items-center gap-2">
            <AlertCircle className={awaitingSave ? "h-4 w-4 text-[#4A230F]" : "h-4 w-4 text-red-700"} />
            <span className={awaitingSave ? "text-[12px] font-semibold text-[#4A230F]" : "text-[12px] font-semibold text-red-800"}>
              {workflowState.failurePhase === "plan-save" ? planPersistenceTitle(workflowState.failureKind) : failureDisplay.title}
            </span>
          </div>
          <p className={awaitingSave ? "mt-1 text-[10px] leading-relaxed text-[#4A230F]" : "mt-1 text-[10px] leading-relaxed text-red-700"}>
            {previousDesignSaveFailed ? "The retained plan belongs to an earlier design. Run ADI for the current design." : workflowState.error}
          </p>
          <button
            type="button"
            onClick={previousDesignSaveFailed ? runCalibrationAutoApply : handleRecoveryRetry}
            disabled={readOnly || recoveryBusy || (previousDesignSaveFailed && bassActionDisabled)}
            className={awaitingSave ? "mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#4A230F] underline underline-offset-2 disabled:opacity-50" : "mt-2 inline-flex items-center gap-1.5 text-[11px] text-red-700 underline underline-offset-2 disabled:opacity-50"}
          >
            {recoveryBusy && <Loader2 className="w-3 h-3 animate-spin" />}
            {recoveryBusy ? "Retrying…" : previousDesignSaveFailed ? "Run ADI Bass Optimisation" : workflowState.failurePhase === "plan-save" ? "Save ADI Result" : RETRY_ASSESSMENT_LABEL}
          </button>
          {workflowState.failurePhase === "plan-save" && !previousDesignSaveFailed && !readOnly && (
            <button
              type="button"
              onClick={handleRunFreshAdi}
              disabled={recoveryBusy || bassActionDisabled}
              className="mt-1 ml-3 inline-flex items-center gap-1.5 text-[11px] text-red-700 underline underline-offset-2 disabled:opacity-50"
            >
              <Sparkles className="w-3 h-3" />
              Run ADI Bass Optimisation
            </button>
          )}
        </div>
      )}

      {isCancelledState && !adiWorkflowRunning && !readOnly && (
        <div className="space-y-1" role="status">
          <p className="text-[12px] text-[#625143]">
            {savedAfterCancel
              ? (deliberatelyCancelled ? "Reassessment cancelled. The saved assessment is unchanged." : "Reassessment interrupted. The saved assessment is unchanged.")
              : (deliberatelyCancelled ? "Electronic commissioning cancelled." : "Electronic commissioning interrupted.")}
            {!savedAfterCancel && hasResults && shared?.hasCurrentResult && " The current bass assessment is available."}
          </p>
          <AdiAssessmentRetryLink
            label={RETRY_ASSESSMENT_LABEL}
            onClick={() => deliberatelyCancelled ? startElectronicRun(electronicKey, true) : runCalibrationAutoApply()}
            disabled={bassActionDisabled || recoveryBusy || hasActiveJob || planRunStatus === "running"}
          />
        </div>
      )}

      {/* ── Timed out state ── */}
      {isTimedOut && !readOnly && (
        <div className="rounded-md border border-[#C1B6AD] bg-[#F1F0EE] p-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-[#4A230F]" />
            <span className="text-[12px] font-semibold text-[#4A230F]">Calculation timed out</span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-[#4A230F]">{BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.TIMED_OUT]}</p>
          <div className="mt-2 flex gap-3">
            <button type="button" onClick={handleTimeoutRetry} disabled={recoveryBusy} className="text-[11px] font-semibold text-[#4A230F] underline underline-offset-2 disabled:opacity-50">
              {recoveryBusy ? "Retrying…" : RETRY_ASSESSMENT_LABEL}
            </button>
            <button type="button" onClick={handleReset} className="text-[11px] text-[#4A230F] underline underline-offset-2">
              Clear
            </button>
          </div>
        </div>
      )}

      </div>
      );
      }