// useAutomaticBassCalculation.js
// ---------------------------------------------------------------------------
// ADI Stage B — the owner's ONE automatic-calculation effect (formerly inline in
// BassBackgroundAnalysisOwner) plus automatic arming of the P14 target sweep.
//
// This is not a second calculation owner: it calls the owner's own onCalculate,
// the same entry the Calculate button uses, once per target + base design. The
// decisions live in automaticBassInitiation.js.
//
// Existing behaviour is preserved: an armed sweep still auto-calculates a
// missing foreground target (scheduler active / partial cache / same-design
// published contract) exactly as before. New: with no armed sweep, the selected
// objective is calculated automatically when its inputs are valid and the
// designer has stopped interacting.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { getP14TargetBackgroundScheduler } from "./p14TargetBackgroundScheduler";
import { decideAutomaticBassCalculation, decideSweepArming, retainedForegroundAttempt } from "./automaticBassInitiation.js";
import { markSessionBaseDesign } from "./optimiseWorkflow/automaticElectronicOptimisation.js";
import { useIsDragActive } from "@/components/state/userInteractionStore.js";
import { useUserQuiet } from "@/components/state/useUserQuiet.js";
import { resolveAssessmentStalled } from "./automaticAssessmentStatus.js";

export function useAutomaticBassCalculation(p) {
  const {
    scopeId, versionId, targetSweepArmed, isProjectHydrationReady, targetKey, canCalculate,
    manualAnalysisRequest, calculationInProgress, cachedContract, completedContractMatches,
    hasPublishedContract, publishedBaseDesign, baseDesignFingerprint, cacheKey,
    targetFamilyProgress, onCalculate, isDragging, heavyActionRunning, stage2Updating, equivalentInFlight,
    targetCacheHydrated, restoredOutdated, productEdit, stage2Owner, selectionBlocked,
  } = p;
  if (typeof window!=="undefined" && window.parent!==window && ["preview--sound-proof-cinema-designer.base44.app","preview-sandbox--6a1166c68ddc81e5ea2cdf6b.base44.app"].includes(location.hostname) && scopeId==="6b1eb109ee22fee2ab5b8d32" && versionId==="6b1eb11287c4570b8db602ba" && !window.__cb12) {
  const tim=window.__cb12=(...args)=>{if(location.search.includes("6b1eb109ee22fee2ab5b8d32"))console.info("CB12 "+Date.now()+" "+JSON.stringify(args))};
  tim("mounted");
  for(const ev of ["click","change"])document.addEventListener(ev,e=>{const n=e.target.closest("button,[role=option],select,input")||e.target;tim(ev,(n.innerText||n.getAttribute("aria-label")||n.tagName).slice(0,55),Math.round(performance.now()-e.timeStamp))},true);
  let prev="";new MutationObserver(ms=>{for(const m of ms)for(const n of m.type==="characterData"?[m.target]:m.addedNodes){if(n.nodeType!==3&&n.childElementCount>8)continue;const s=n.textContent||"";if(s.length<900){const t=s.match(/Calculated and saved[.]|Performance (?:is )?current|^Saved$|^Saving…$|Saving bass performance|[Ss]ave outcome unverified|Checking saved performance|Optimising bass|Calculating bass|Assessing bass|Updating performance|^SUB ?[1-5]-12$|^Level [1234]$/i);if(t&&prev!==t[0]){prev=t[0];tim("status",prev);requestAnimationFrame(()=>requestAnimationFrame(()=>tim("frame",t[0])))}}}}).observe(document.body,{subtree:true,childList:true,characterData:true});
  new PerformanceObserver(list=>list.getEntries().forEach(r=>{if(r.duration>=200)tim("long",Math.round(r.startTime+performance.timeOrigin),Math.round(r.duration))})).observe({type:"longtask"});
  }
  const pointerBusy = useIsDragActive();
  const userQuiet = useUserQuiet();
  const autoCalculatedKeyRef = useRef(null);
  const sessionBaselineRef = useRef(null);
  const [designChangedThisSession, setDesignChangedThisSession] = useState(false);

  useEffect(() => {
    autoCalculatedKeyRef.current = null;
    sessionBaselineRef.current = null;
    setDesignChangedThisSession(false);
  }, [scopeId, versionId]);

  // The first settled calculation identity is the restored design. Any later
  // identity (a sub move, a product or target change) is a change made now.
  useEffect(() => {
    if (!canCalculate || !cacheKey) return;
    if (sessionBaselineRef.current === null) { sessionBaselineRef.current = cacheKey; return; }
    if (sessionBaselineRef.current !== cacheKey) setDesignChangedThisSession(true);
  }, [canCalculate, cacheKey]);

  useEffect(() => {
    if (!isProjectHydrationReady || !targetKey || !canCalculate) return;
    // A cached selection can supersede a running calculation without
    // ever queuing a replacement. Release its attempt before the cache exit.
    autoCalculatedKeyRef.current = retainedForegroundAttempt(
      autoCalculatedKeyRef.current, targetKey, baseDesignFingerprint, targetCacheHydrated,
      productEdit?.current === cacheKey && !!cacheKey
    );
    if (manualAnalysisRequest || calculationInProgress) return;
    if (cachedContract) return; // Already cached — publish effect handles it
    // A current Published Engineering Contract is already the foreground
    // authority; restoration must win and remain idle.
    if (completedContractMatches) return;
    // Only auto-calculate once per target key + base design fingerprint.
    const autoKey = `${targetKey}|${baseDesignFingerprint}`;
    if (autoCalculatedKeyRef.current === autoKey) return;
    const scheduler = getP14TargetBackgroundScheduler();
    // The scheduler is already calculating this target — reuse its job.
    if (scheduler.currentTarget?.key === targetKey) return;
    // ADI Stage C is already calculating this exact product and objective: wait for it.
    if (equivalentInFlight) return;
    const hasPartialCache = targetFamilyProgress.resolved > 0
      && targetFamilyProgress.resolved < targetFamilyProgress.total;
    // A published contract for a DIFFERENT target is eligible only when it
    // belongs to the SAME physical design (legacy contracts without a base
    // fingerprint are treated conservatively).
    const hasPublishedDifferentTarget = hasPublishedContract
      && !!publishedBaseDesign
      && publishedBaseDesign === baseDesignFingerprint;
    const armedRun = targetSweepArmed
      && (scheduler.hasActiveBatchWork() || hasPartialCache || hasPublishedDifferentTarget);
    const productChanged = !!cacheKey && productEdit?.current === cacheKey;
    if (productChanged && (selectionBlocked || pointerBusy || isDragging || heavyActionRunning
        || !targetCacheHydrated)) return;
    const decision = decideAutomaticBassCalculation({
      productChanged, pointerBusy, stage2Owner,
      canCalculate, manualAnalysisRequest, calculationInProgress, cachedContract,
      completedContractMatches, alreadyAttempted: false, isDragging, userQuiet,
      heavyActionRunning, stage2Updating, hasPublishedContract, designChangedThisSession,
      targetCacheHydrated, restoredOutdated,
    });
    if ((!armedRun || productChanged) && !decision.run) return;
    const result = onCalculate();
    if (result?.action === "queued") autoCalculatedKeyRef.current = autoKey;
  }, [targetSweepArmed, isProjectHydrationReady, targetKey, canCalculate, manualAnalysisRequest,
    calculationInProgress, cachedContract, completedContractMatches, hasPublishedContract,
    publishedBaseDesign, baseDesignFingerprint, targetFamilyProgress.resolved,
    targetFamilyProgress.total, onCalculate, isDragging, userQuiet, heavyActionRunning,
    stage2Updating, designChangedThisSession, equivalentInFlight, targetCacheHydrated, restoredOutdated,
    cacheKey, productEdit, stage2Owner, selectionBlocked, pointerBusy]);

  // ADI Stage E: the automatic path has genuinely stopped short (its one
  // attempt for this design + objective ended without a current result). An
  // outdated restored design is refreshed automatically, never offered Retry.
  const assessmentStalled = resolveAssessmentStalled({
    isProjectHydrationReady, targetKey, canCalculate, manualAnalysisRequest, calculationInProgress,
    cachedContract, completedContractMatches,
    autoAttemptedForIdentity: !!targetKey && autoCalculatedKeyRef.current === `${targetKey}|${baseDesignFingerprint}`,
  });

  return { designChangedThisSession, assessmentStalled };
}

/**
 * Arms the existing P14 target sweep once the selected result is current, and
 * records which physical designs this session calculated so automatic
 * electronic optimisation never runs on a merely-opened saved design.
 */
export function useAutomaticSweepArming(p) {
  const {
    scopeId, versionId, baseDesignFingerprint, canCalculate, hasPublishedCurrentDesign,
    manualAnalysisRequest, calculationInProgress, targetSweepArmed, setTargetSweepArmed,
    isDragging, designChangedThisSession,
  } = p;
  const userQuiet = useUserQuiet();

  useEffect(() => {
    if (calculationInProgress || (hasPublishedCurrentDesign && designChangedThisSession)) {
      markSessionBaseDesign(scopeId, versionId, baseDesignFingerprint);
    }
  }, [scopeId, versionId, baseDesignFingerprint, calculationInProgress, hasPublishedCurrentDesign, designChangedThisSession]);

  useEffect(() => {
    if (decideSweepArming({
      targetSweepArmed, canCalculate, hasPublishedCurrentDesign, manualAnalysisRequest,
      calculationInProgress, isDragging, userQuiet,
    })) setTargetSweepArmed(true);
  }, [targetSweepArmed, canCalculate, hasPublishedCurrentDesign, manualAnalysisRequest,
    calculationInProgress, isDragging, userQuiet, setTargetSweepArmed]);
}