// p14TargetBackgroundScheduler.js — Background scheduler for P14 target cache.
//
// After the foreground target completes, this scheduler quietly calculates
// the remaining 7 P14 target combinations one at a time. Results are stored
// in the persistent target cache (p14TargetCache.js) and NEVER published to
// the live UI.
//
// Key guarantees:
//   - One speculative target at a time (no concurrent heavy calculations)
//   - Yields between targets to keep UI responsive
//   - Cancels immediately when the design changes (baseDesignFingerprint mismatch)
//   - Never touches completedBassResultStore or the live UI
//   - Skips targets that are already cached

import {
  BASS_OPTIMISER_POOL_PROPERTY,
  BASS_OPTIMISER_VERSIONS,
  bassOptimiserVersionSignature,
  validateOptimiserVersions,
} from "./bassOptimiserWorkerProtocol";
import { computeCalibrationFingerprint } from "./bassAnalysisFingerprints";
import { buildBassResultCacheKey } from "./bassResultAuthority";
import { buildCompactContractFromWorkerResult } from "./p14TargetContractBuilder";
import { getTargetCacheEntry, getTargetCacheProgress, setTargetCacheEntry, setLimitedTargetCacheEntry, flushTargetCachePersistence } from "./p14TargetCache";
import { isValidLimitedP14Contract } from "./p14LimitedTargetAuthority";
import { resolveBackgroundTargetAdvance, captureTargetFailureDiagnostics, formatDiagnosticLine, createSweepDiagnostics, MAX_BACKGROUND_TARGET_RETRIES, classifyBackgroundPoolFailure, captureGenerationFailureDiagnostics, formatGenerationFailureLine } from "./p14TargetBackgroundDiagnostics";
import { requeueInterruptedTargetOnSoftPause } from "./p14TargetSoftPauseRequeue";
import { pushP14BgTimingRecordFromTimings } from "./p14BgTimingsBuffer";
import { orderBackgroundTargets } from "./p14TargetPriorityOrder";
import { safeConsole } from "@/components/utils/safeConsole";
import { getOptimiseWorkflowState, subscribeOptimiseWorkflow } from "./optimiseWorkflow/optimiseWorkflowStore";
import { getTargetBankIdentity } from "./p14TargetCache";
import { subscribe as subscribeUserInteraction, isUserInteracting, getIdleResumeDeadline } from "@/components/state/userInteractionStore";
import { beginP14AnalysisJob, pauseP14AnalysisJob, publishP14AnalysisProgress } from "./p14AnalysisProgressStore";

const createWorker = () => new Worker(
  new URL("../../utils/bassOptimiser.worker.js", import.meta.url),
  { type: "module", name: bassOptimiserVersionSignature() },
);

const BACKGROUND_IDLE_DELAY_MS = 1500;
// Genuine interaction already has its own quiet window and runNext rechecks it.
// Bound the additional idle-callback delay after that window, also in a busy tab.
const BACKGROUND_IDLE_TIMEOUT_MS = 250;
// FIX 9: Worker watchdog — terminates a background worker that never settles.
// Generous: bass calculations typically take 5-20s; 60s catches genuine hangs
// without killing legitimate long calculations.
const BACKGROUND_WORKER_WATCHDOG_MS = 60000;

export class P14TargetBackgroundScheduler {
  constructor() {
    this.worker = null;
    this.requestSequence = 0;
    this.queue = [];
    this.currentBaseDesignFingerprint = null;
    this.currentTarget = null;
    this.cancelled = false;
    this.running = false;
    this.projectId = null;
    this.designContext = null;
    this.allTargets = [];
    this.foregroundTargetKey = null;
    this.delayHandle = null;
    this.idleHandle = null;
    // Idle-only background: pending deferred completion + its idle-wait timer.
    this.pendingCompletion = null;
    this.completionProcessHandle = null;
    // FIX 5: Foreground-calculate pause flag. When true, scheduleNext() does not
    // arm the idle timer — the background sweep waits for an explicit
    // resumeAfterForegroundCalculate() call from the owner.
    this.foregroundCalculateInProgress = false;
    // FIX 9: Worker watchdog handle. Cleared on terminal worker message/error.
    this.workerWatchdogHandle = null;
    // Bounded retry + sweep diagnostic state. Reset on design/project change.
    this.retryCounts = new Map();     // targetKey -> attempt count
    this.failedTargets = new Set();   // targetKeys that exhausted retry this sweep
    this.sweepDiagnostics = createSweepDiagnostics();
    // Subscribe once to the shared user-interaction authority. Any meaningful
    // interaction (pointerdown, wheel, keydown, drag) pauses speculative work
    // and resets the 3-second idle-resume timer. Hover/pointermove are ignored.
    this._interactionUnsub = subscribeUserInteraction(() => this.onInteraction());
  }

  /**
   * Shared user-interaction callback: pause speculative work immediately on
   * any meaningful interaction. Preserves the queue and completed cache; only
   * the in-flight worker is terminated. Resume is driven by scheduleNext's
   * idle gate (3-second sustained inactivity).
   */
  onInteraction() {
    if (this.cancelled) return;
    const hasActiveWork = this.running
      || this.delayHandle != null
      || this.idleHandle != null
      || !!this.pendingCompletion;
    if (!hasActiveWork) return;
    this.pauseForInteraction();
  }

  /**
   * Pause speculative work without losing the queue or completed cache. The
   * in-flight worker is terminated; scheduleNext re-arms with the idle gate so
   * background only resumes after sustained inactivity. A held completion is
   * re-armed to process after the new quiet period.
   */
  pauseForInteraction() {
    this.cancelScheduledStart();
    if (this.completionProcessHandle != null) {
      clearTimeout(this.completionProcessHandle);
      this.completionProcessHandle = null;
    }
    this.clearWorkerWatchdog();
    // SOFT pause: capture the in-flight target before terminating so it can be
    // requeued at the FRONT (restarts first after 3s idle). HARD cancel goes
    // through cancel() and does NOT requeue against the old fingerprint.
    const interruptedTarget = this.currentTarget;
    const interruptedFingerprint = this.currentBaseDesignFingerprint;
    this.terminateWorker();
    this.currentTarget = null;
    this.running = false;
    // FIX 6: Publish "paused" status so the UI shows "Paused — N of 8 prepared".
    publishP14AnalysisProgress(this.projectId, this.versionId, {
      baseDesignFingerprint: this.currentBaseDesignFingerprint,
      status: "paused",
      activeTargetKey: null,
      activeStartedAtMs: null,
    });
    pauseP14AnalysisJob(this.projectId, this.versionId, { baseDesignFingerprint: this.currentBaseDesignFingerprint });
    if (this.pendingCompletion) {
      this.armCompletionProcessTimer();
      return;
    }
    if (interruptedTarget) {
      requeueInterruptedTargetOnSoftPause({
        queue: this.queue, target: interruptedTarget,
        targetBaseDesignFingerprint: interruptedFingerprint,
        currentBaseDesignFingerprint: this.currentBaseDesignFingerprint,
        projectId: this.projectId,
        versionId: this.versionId,
        pendingCompletionTargetKey: this.pendingCompletion?.target?.key ?? null,
      });
    }
    this.scheduleNext();
  }

  /** Schedule background calculation of remaining targets. Same design →
    *  update foreground target and continue; changed design → cancel+restart.
    *
    *  Remaining targets are ordered by the RP22 level priority for the selected
    *  (foreground) target, same basis first (see p14TargetPriorityOrder.js). */
  schedule({ projectId, versionId, baseDesignFingerprint, foregroundTargetKey, allTargets, designContext }) {
    if (this.currentBaseDesignFingerprint !== baseDesignFingerprint || this.projectId !== projectId
        || this.versionId !== (versionId || "free")) {
      this.cancel({ superseded: this.projectId === projectId && this.versionId === (versionId || "free") });
      this.currentBaseDesignFingerprint = baseDesignFingerprint;
    }
    // FIX 7: Always reset retry/failure state on a fresh schedule() call so
    // a retryable-partial sweep gets a clean retry budget for missing targets.
    // Verified cached targets are skipped by runNext() — only missing targets
    // are re-attempted.
    this.retryCounts.clear();
    this.failedTargets.clear();
    this.sweepDiagnostics = createSweepDiagnostics();

    this.cancelled = false;
    this.foregroundCalculateInProgress = false;
    this.projectId = projectId;
    this.versionId = versionId || "free";
    this.foregroundTargetKey = foregroundTargetKey;
    this.allTargets = allTargets;
    this.designContext = designContext;

    // Remaining targets follow the selected target in the RP22 level priority
    // order (p14TargetPriorityOrder.js), same basis first.
    this.queue = orderBackgroundTargets(allTargets, foregroundTargetKey)
      .filter((target) => target.key !== this.currentTarget?.key);

    if (!this.running) this.scheduleNext();
  }

  /** The designer selected a different target while this batch is live. Re-order
    *  the not-yet-run targets for the new selection WITHOUT cancelling the batch,
    *  the in-flight worker or any completed result. Targets that exhausted their
    *  retries stay out of the queue; completed targets are skipped by runNext(). */
  reprioritise(foregroundTargetKey) {
    if (this.cancelled || !this.currentBaseDesignFingerprint
        || !Array.isArray(this.allTargets) || this.allTargets.length === 0) return;
    if (this.foregroundTargetKey === foregroundTargetKey) return;
    this.foregroundTargetKey = foregroundTargetKey;
    this.queue = orderBackgroundTargets(this.allTargets, foregroundTargetKey)
      .filter((target) => target.key !== this.currentTarget?.key
        && !this.failedTargets.has(target.key));
  }

  runNext() {
    if (this.cancelled) { this.running = false; return; }

    // FIX 4: Re-check the live interaction state immediately before starting
    // ANY speculative worker. Elapsed time alone must never override an active
    // drag — the idle timer callback fires at lastInteractionAt + 3000, but a
    // long-held drag keeps lastInteractionAt fresh via continuous pointerdown
    // events. This guard ensures that even if the timer fires during an active
    // drag, no worker starts. Re-arm scheduleNext to wait for genuine idle.
    if (isUserInteracting()) {
      this.running = false;
      this.currentTarget = null;
      const isDev = typeof import.meta !== "undefined" && import.meta.env && import.meta.env.DEV === true;
      if (isDev) console.log("[p14-sweep-gate]", "BLOCKED — user interacting, re-arming idle gate");
      this.scheduleNext();
      return;
    }

    // Skip already-cached targets
    while (this.queue.length > 0) {
      const target = this.queue[0];
      const cached = getTargetCacheEntry(this.projectId, this.versionId, this.currentBaseDesignFingerprint, target.key);
      if (cached) {
        this.queue.shift();
        continue;
      }
      break;
    }

    if (this.queue.length === 0) {
      this.terminateWorker();
      this.running = false;
      this.currentTarget = null;
      // Report partial family if some targets exhausted retry. Do not
      // pretend the family is 8/8 — successfully completed targets are
      // flushed, missing targets remain identifiable for a later sweep.
      const allKeys = (this.allTargets || []).map((t) => t.key);
      const progress = getTargetCacheProgress(this.projectId, this.versionId, this.currentBaseDesignFingerprint, allKeys);
      const failed = this.sweepDiagnostics.failedAfterRetry;
      // FIX 6/7: Distinguish "complete" (8/8), "retryable-partial" (some failed),
      // and "calculating" (should not reach here with remaining work).
      const status = progress.resolved >= progress.total && progress.total > 0
        ? "complete"
        : failed.length > 0
          ? "retryable-partial"
          : "calculating";
      publishP14AnalysisProgress(this.projectId, this.versionId, {
        baseDesignFingerprint: this.currentBaseDesignFingerprint,
        status,
        completed: progress.resolved,
        total: progress.total,
        completedDurationsMs: progress.completedDurationsMs,
        failedTargetKeys: failed,
        activeTargetKey: null,
        activeStartedAtMs: null,
      });
      const limitedCount = progress.limitedTargetKeys?.length || 0;
      if (failed.length > 0) {
        safeConsole.warn("p14-bg", `sweep complete: ${progress.ready}/${progress.total} cached (${limitedCount} limited), ${failed.length} failed: ${failed.join(', ')}`);
      } else {
        safeConsole.log("p14-bg", `sweep complete: ${progress.ready}/${progress.total} cached (${limitedCount} limited)`);
      }
      // Persist the completed family as one coherent batch. Per-target results
      // stayed memory-first during the sweep; the terminal flush writes the
      // complete snapshot without seven or eight redundant database updates.
      this.flushSettledFamily();
      return;
    }

    this.running = true;
    const target = this.queue.shift();
    /*SP10*/globalThis.__sp10?.("bg",target.key);/*END10*/this.currentTarget = target;
    const allKeys = (this.allTargets || []).map((item) => item.key);
    const progress = getTargetCacheProgress(this.projectId, this.versionId, this.currentBaseDesignFingerprint, allKeys);
    beginP14AnalysisJob(this.projectId, this.versionId, {
      baseDesignFingerprint: this.currentBaseDesignFingerprint,
      targetKey: target.key,
      completed: progress.resolved,
      total: progress.total,
      completedDurationsMs: progress.completedDurationsMs,
    });
    safeConsole.log("p14-bg", `target ${target.key}: starting background calculation (fingerprint ${this.currentBaseDesignFingerprint?.substring(0, 24)}...)`);
    this.runTarget(target);
  }

  runTarget(target) {
    const { payload: basePayload, sources, usableLfHz, rspRawCurve, perSeatRawCurves, fingerprints, fingerprintInputs } = this.designContext;

    // Build modified payload for this target
    const payload = {
      ...basePayload,
      selectedP14TargetDb: target.db,
      p14TargetBasis: target.basis,
      p14TargetLevel: target.level,
      selectedP14RequiredExtensionHz: target.p14RequiredExtensionHz,
      p18TargetBasis: target.p18TargetBasis,
      selectedP18RequiredExtensionHz: target.p18RequiredExtensionHz,
    };

    // Compute target-specific calibration fingerprint
    const targetFingerprintInputs = {
      ...fingerprintInputs,
      selectedP14TargetDb: target.db,
      p14TargetBasis: target.basis,
      p14TargetLevel: target.level,
    };
    const calibrationFingerprint = computeCalibrationFingerprint(targetFingerprintInputs);
    // Use the SAME full cache key as the foreground path so background contracts
    // have identical fingerprint identity (job.resultFingerprint === cacheKey).
    // The raw calibration fingerprint alone would produce contracts with a
    // different fingerprint format, causing completedContractMatches to fail
    // when a cached target is promoted.
    const fingerprint = buildBassResultCacheKey(calibrationFingerprint);

    const identity = {
      fingerprint,
      geometryFingerprint: fingerprints?.geometry ?? null,
      productFingerprint: fingerprints?.product ?? null,
      calibrationFingerprint,
      ...BASS_OPTIMISER_VERSIONS,
      canonicalPriorityMode: "canonical-physics-eq",
      poolId: null,
      selectedP14TargetDb: target.db,
      p14TargetBasis: target.basis,
      p14TargetLevel: target.level,
      selectedP14RequiredExtensionHz: target.p14RequiredExtensionHz,
      p18TargetBasis: target.p18TargetBasis,
      selectedP18RequiredExtensionHz: target.p18RequiredExtensionHz,
    };

    const targetBaseDesignFingerprint = this.currentBaseDesignFingerprint;

    try {
      // A successful target can leave one warm worker for the next target
      // of the same batch. Each job still gets a fresh payload and identity.
      const worker = this.worker ??= createWorker();
      const requestId = `p14-bg-${Date.now()}-${++this.requestSequence}`;
      worker.onmessage = (event) => {
        if (this.worker !== worker || event.data?.requestId !== requestId
            || this.currentTarget !== target || this.currentBaseDesignFingerprint !== targetBaseDesignFingerprint) return;
        this.handleWorkerMessage(event.data, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint);
      };
      worker.onerror = () => {
        if (this.worker === worker && this.currentTarget === target)
          this.handleWorkerError(target, targetBaseDesignFingerprint, fingerprint, calibrationFingerprint);
      };
      worker.postMessage({
        requestId,
        fingerprint,
        identity,
        ...BASS_OPTIMISER_VERSIONS,
        payload,
        collectDiagnostics: false,
        origin: "p14-background",
      });
      // FIX 9: Arm the worker watchdog. If the worker never sends a terminal
      // message within BACKGROUND_WORKER_WATCHDOG_MS, terminate it and treat
      // the attempt as a failure (follows the normal retry/partial lifecycle).
      this.armWorkerWatchdog(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint);
    } catch (e) {
      this.handleWorkerError(target, targetBaseDesignFingerprint, fingerprint, calibrationFingerprint);
    }
  }

  // FIX 9: Arm the worker watchdog timer.
  armWorkerWatchdog(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint) {
    this.clearWorkerWatchdog();
    this.workerWatchdogHandle = setTimeout(() => {
      this.workerWatchdogHandle = null;
      if (this.cancelled) return;
      safeConsole.warn("p14-bg", `target ${target.key}: worker watchdog timeout (${BACKGROUND_WORKER_WATCHDOG_MS}ms) — terminating`);
      this.terminateWorker();
      this.handleTargetFailure(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, null, 'worker-watchdog-timeout');
    }, BACKGROUND_WORKER_WATCHDOG_MS);
  }

  // FIX 9: Clear the worker watchdog timer.
  clearWorkerWatchdog() {
    if (this.workerWatchdogHandle != null) {
      clearTimeout(this.workerWatchdogHandle);
      this.workerWatchdogHandle = null;
    }
  }

  handleWorkerMessage(message, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint) {
    if (this.cancelled) { this.clearWorkerWatchdog(); this.terminateWorker(); return; }
    // Only a TERMINAL message ends the job. A progress/non-terminal
    // message must NOT disarm the watchdog: doing so left a worker that then
    // went silent permanently "in flight" (running=true, no timer), so the
    // sweep froze and the owner never recovered it. Re-arm the watchdog on
    // non-terminal messages instead, so a silent worker death is still caught
    // at the timeout and pushed through the existing retry → fail lifecycle.
    const isTerminal = message.type === "complete" || message.type === "error";
    if (!isTerminal) {
      this.armWorkerWatchdog(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint);
      return;
    }
    this.clearWorkerWatchdog();
    if (message.fingerprint !== fingerprint) {
      safeConsole.warn("p14-bg", `target ${target.key}: fingerprint mismatch (expected ${fingerprint?.substring(0, 24)}..., got ${message.fingerprint?.substring(0, 24)}...)`);
      this.handleTargetFailure(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, null, 'fingerprint-mismatch');
      return;
    }
    if (message.type === "error") {
      safeConsole.warn("p14-bg", `target ${target.key}: worker returned error: ${message.error || "unknown"}`);
      this.handleTargetFailure(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, null, 'worker-error');
      return;
    }
    if (message.type !== "complete") return; // ignore progress

    const compatibility = validateOptimiserVersions(message, BASS_OPTIMISER_VERSIONS);
    if (!compatibility.valid) {
      safeConsole.warn("p14-bg", `target ${target.key}: rejected incompatible worker result (${compatibility.message})`);
      this.handleTargetFailure(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, null, 'version-incompatible');
      return;
    }

    const pool = message[BASS_OPTIMISER_POOL_PROPERTY];

    // Mirror the foreground classification order (bassBackgroundAnalysisStore.js):
    // inspect generationStatus BEFORE candidate count. A non-complete
    // generationStatus (e.g. "invalid-inputs", "invalid-anchor") is the real
    // failure reason — do NOT mask it as "empty-pool". Only fall back to
    // "no-candidates" when generation completed but the pool is genuinely empty.
    const poolFailureReason = classifyBackgroundPoolFailure(pool);
    if (poolFailureReason !== null) {
      this.terminateWorker();
      if (poolFailureReason !== 'no-candidates' && poolFailureReason !== 'no-pool') {
        // Non-complete generationStatus — capture compact diagnostics and log
        // the real failure reason (invalid-inputs / invalid-anchor / etc.).
        const retryCount = this.retryCounts.get(target.key) || 0;
        const genDiag = captureGenerationFailureDiagnostics({
          targetKey: target.key,
          pool,
          designContext: this.designContext,
          fingerprint,
          baseDesignFingerprint: targetBaseDesignFingerprint,
          retryCount,
        });
        safeConsole.warn("p14-bg", formatGenerationFailureLine(genDiag));
      }
      this.handleTargetFailure(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, null, poolFailureReason);
      return;
    }

    const workerResult = {
      pool,
      identity: message.identity,
      calibrationFingerprint,
      fingerprint,
      protocolVersion: message.protocolVersion,
      poolVersion: message.poolVersion,
      engineVersion: message.engineVersion,
      resultSchemaVersion: message.resultSchemaVersion,
      metricSchemaVersion: message.metricSchemaVersion,
    };

    // Idle-only background: if the user is interacting, defer the heavy
    // synchronous contract-construction path. Hold the completed worker
    // result and process it once the app is genuinely idle. This avoids a
    // worker-completion spike landing in the middle of an interaction.
    if (isUserInteracting()) {
      this.terminateWorker();
      this.running = false;
      this.currentTarget = null;
      this.holdPendingCompletion({ workerResult, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint });
      return;
    }

    this.processCompletedWorkerResult(workerResult, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint);
  }

  /**
   * Hold a completed worker result pending idle processing.
   */
  holdPendingCompletion(pending) {
    this.pendingCompletion = pending;
    this.armCompletionProcessTimer();
  }

  /**
   * Arm a timer that processes the pending completion once the app is idle
   * (3-second sustained inactivity). Re-arms if still interacting on fire.
   */
  armCompletionProcessTimer() {
    if (this.completionProcessHandle != null) clearTimeout(this.completionProcessHandle);
    const now = Date.now();
    const wait = Math.max(0, getIdleResumeDeadline() - now);
    this.completionProcessHandle = setTimeout(() => {
      this.completionProcessHandle = null;
      this.tryProcessPendingCompletion();
    }, wait);
  }

  /**
   * Process the pending completion once idle. Discards if the design changed
   * while waiting — stale background authority must never be processed.
   */
  tryProcessPendingCompletion() {
    if (!this.pendingCompletion) return;
    if (this.cancelled) { this.pendingCompletion = null; return; }
    if (isUserInteracting()) {
      this.armCompletionProcessTimer();
      return;
    }
    const pending = this.pendingCompletion;
    this.pendingCompletion = null;
    if (pending.targetBaseDesignFingerprint !== this.currentBaseDesignFingerprint) {
      safeConsole.log("p14-bg", `target ${pending.target.key}: discarded deferred result (design changed while waiting)`);
      this.handleTargetFailure(pending.target, pending.fingerprint, pending.calibrationFingerprint, pending.targetBaseDesignFingerprint, null, 'design-changed-while-deferred');
      return;
    }
    this.processCompletedWorkerResult(pending.workerResult, pending.target, pending.fingerprint, pending.calibrationFingerprint, pending.targetBaseDesignFingerprint);
  }

  /** Build, validate, compact, and cache a completed worker result. Timings
    *  are always collected and pushed to the preview ring buffer. */
  processCompletedWorkerResult(workerResult, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint) {
    // FIX 10: Wrap the entire main-thread construction path so a synchronous
    // exception cannot strand the batch. Any exception becomes a normal target
    // attempt failure and follows the same retry/partial lifecycle.
    try {
      return this._processCompletedWorkerResultInner(workerResult, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint);
    } catch (e) {
      safeConsole.warn("p14-bg", `target ${target.key}: main-thread construction error: ${e?.message || e}`);
      this.terminateWorker();
      this.handleTargetFailure(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, null, 'construction-exception');
      return;
    }
  }

  _processCompletedWorkerResultInner(workerResult, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint) {
    const isDev = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.DEV) === true;
    const timings = {};
    const time = (key, fn) => {
      const s = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      const r = fn();
      timings[key] = (timings[key] || 0) + (((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - s);
      return r;
    };

    const compactContract = time("contract", () => buildCompactContractFromWorkerResult({
      workerResult,
      sources: this.designContext.sources,
      usableLfHz: this.designContext.usableLfHz,
      rspRawCurve: this.designContext.rspRawCurve,
      perSeatRawCurves: this.designContext.perSeatRawCurves,
      primarySeatIds: this.designContext.primarySeatIds,
      fingerprints: this.designContext.fingerprints,
      target,
      timings,
    }));

    // Detect a LIMITED P14 contract: the calculation succeeded but the
    // requested P14 dBC is physically unattainable. This is a terminal
    // engineering result, not a failure. Store via the limited cache path
    // so the authoritative cache gate is not weakened.
    const isLimited = compactContract && isValidLimitedP14Contract(compactContract);

    // Attempt insertion into the target cache.
    //   - AUTHORITATIVE contracts → setTargetCacheEntry
    //   - LIMITED contracts → setLimitedTargetCacheEntry (separate path)
    // Batch persistence: each verified target enters the in-memory family now;
    // completion, cancellation and page-close boundaries flush one coherent
    // ProjectAnalysisCache update for the family.
    const insertResult = compactContract
      ? (isLimited
        ? time("cacheInsert", () => setLimitedTargetCacheEntry(
            this.projectId,
            this.versionId,
            this.currentBaseDesignFingerprint,
            target.key,
            compactContract,
            { deferPersistence: true },
          ))
        : time("cacheInsert", () => setTargetCacheEntry(
            this.projectId,
            this.versionId,
            this.currentBaseDesignFingerprint,
            target.key,
            compactContract,
            { deferPersistence: true },
          )))
      : false;

    // Verify readback: the cache must return the same entry (authoritative
    // OR limited). A target is complete ONLY when insertion returns true
    // AND getTargetCacheEntry readback returns the contract.
    const readback = insertResult
      ? time("readback", () => getTargetCacheEntry(this.projectId, this.versionId, this.currentBaseDesignFingerprint, target.key))
      : null;

    /*SP10*/globalThis.__sp10?.("pt",target.key,Object.fromEntries(Object.entries(timings).map(([k,v])=>[k,Math.round(v)])));/*END10*/pushP14BgTimingRecordFromTimings(target.key, timings);
    if (isDev) {
      const keys = ["select", "finalResponse", "authority", "applyAuthority", "metricAuthority", "publication", "adapter", "compact", "graphPayload", "cacheInsert", "readback"];
      const total = keys.reduce((sum, k) => sum + (timings[k] || 0), 0);
      safeConsole.log("p14-bg-timing", `target ${target.key} | select:${(timings.select||0).toFixed(1)} finalResponse:${(timings.finalResponse||0).toFixed(1)} authority:${(timings.authority||0).toFixed(1)} applyAuthority:${(timings.applyAuthority||0).toFixed(1)} metricAuthority:${(timings.metricAuthority||0).toFixed(1)} publication:${(timings.publication||0).toFixed(1)} adapter:${(timings.adapter||0).toFixed(1)} compact:${(timings.compact||0).toFixed(1)} (graphPayload:${(timings.graphPayload||0).toFixed(1)}) cacheInsert:${(timings.cacheInsert||0).toFixed(1)} readback:${(timings.readback||0).toFixed(1)} total:${total.toFixed(1)} ms`);
    }

    const fingerprintChanged = targetBaseDesignFingerprint !== this.currentBaseDesignFingerprint;
    const retryCount = this.retryCounts.get(target.key) || 0;

    const decision = resolveBackgroundTargetAdvance({
      insertResult,
      readbackResult: !!readback,
      retryCount,
      maxRetries: MAX_BACKGROUND_TARGET_RETRIES,
      fingerprintChanged,
      cancelled: this.cancelled,
      isLimited,
      contract: compactContract,
    });

    const failureReason = !compactContract
      ? 'contract-build-null'
      : !insertResult
        ? 'insert-rejected'
        : !readback
          ? 'readback-missing'
          : 'unknown';

    this.applyTargetDecision(decision, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, compactContract, workerResult, failureReason);
  }

  handleWorkerError(target, targetBaseDesignFingerprint, fingerprint, calibrationFingerprint) {
    this.clearWorkerWatchdog();
    if (this.cancelled) { this.terminateWorker(); return; }
    this.handleTargetFailure(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, null, 'worker-error');
  }

  /**
   * Unified failure handler: applies the advance/retry/fail/discard decision
   * for a target that did not produce a verified cache entry. Captures exact
   * failure diagnostics without exposing large arrays.
   */
  handleTargetFailure(target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, compactContract, failureReason) {
    const fingerprintChanged = targetBaseDesignFingerprint !== this.currentBaseDesignFingerprint;
    const retryCount = this.retryCounts.get(target.key) || 0;

    const decision = resolveBackgroundTargetAdvance({
      insertResult: false,
      readbackResult: false,
      retryCount,
      maxRetries: MAX_BACKGROUND_TARGET_RETRIES,
      fingerprintChanged,
      cancelled: this.cancelled,
    });

    this.applyTargetDecision(decision, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, compactContract, null, failureReason);
  }

  /**
   * Apply a scheduler decision for a completed (or failed) target.
   * Updates the worker, retry and sweep state, then advances to the
   * next target via the idle-delay scheduler. This replaces the old
   * unconditional yieldAndRunNext() that silently lost failed targets.
   */
  applyTargetDecision(decision, target, fingerprint, calibrationFingerprint, targetBaseDesignFingerprint, compactContract, workerResult, failureReason) {
    if (decision.action === "advance" && this.worker && this.queue.length && !this.cancelled
        && targetBaseDesignFingerprint === this.currentBaseDesignFingerprint) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
    } else {
      this.terminateWorker();
    }

    switch (decision.action) {
      case 'advance': {
        this.retryCounts.delete(target.key);
        const allKeys = (this.allTargets || []).map((item) => item.key);
        const progress = getTargetCacheProgress(this.projectId, this.versionId, this.currentBaseDesignFingerprint, allKeys);
        publishP14AnalysisProgress(this.projectId, this.versionId, {
          baseDesignFingerprint: this.currentBaseDesignFingerprint,
          status: progress.resolved >= progress.total && progress.total > 0 ? "complete" : "calculating",
          completed: progress.resolved,
          total: progress.total,
          completedDurationsMs: progress.completedDurationsMs,
          activeTargetKey: null,
          activeStartedAtMs: null,
        });
        safeConsole.log("p14-bg", `target ${target.key}: cached successfully (fingerprint ${fingerprint?.substring(0, 24)}...)`);
        if (!this.sweepDiagnostics.retried.includes(target.key)) {
          this.sweepDiagnostics.insertedFirstTry.push(target.key);
        }
        break;
      }
      case 'limited': {
        // LIMITED: a terminal capability-limited result. The target is
        // resolved (will not be retried) but is NOT authoritative — it
        // carries P14 capability data only, no P18/P19/P20. Count it as
        // resolved so the sweep can reach 8/8 and report "complete".
        this.retryCounts.delete(target.key);
        const allKeys = (this.allTargets || []).map((item) => item.key);
        const progress = getTargetCacheProgress(this.projectId, this.versionId, this.currentBaseDesignFingerprint, allKeys);
        publishP14AnalysisProgress(this.projectId, this.versionId, {
          baseDesignFingerprint: this.currentBaseDesignFingerprint,
          status: progress.resolved >= progress.total && progress.total > 0 ? "complete" : "calculating",
          completed: progress.resolved,
          total: progress.total,
          completedDurationsMs: progress.completedDurationsMs,
          activeTargetKey: null,
          activeStartedAtMs: null,
        });
        safeConsole.log("p14-bg", `target ${target.key}: LIMITED (capability below requested P14 target) — terminal, not retried`);
        if (!this.sweepDiagnostics.retried.includes(target.key)) {
          this.sweepDiagnostics.insertedFirstTry.push(target.key);
        }
        break;
      }
      case 'retry': {
        this.retryCounts.set(target.key, decision.retryCount);
        if (!this.sweepDiagnostics.retried.includes(target.key)) {
          this.sweepDiagnostics.retried.push(target.key);
        }
        // Requeue at front for retry after idle delay. The target is NOT
        // silently lost — it will be re-attempted once before failing.
        this.queue.unshift(target);
        safeConsole.warn("p14-bg", `target ${target.key}: insertion failed (${failureReason}), requeueing for retry ${decision.retryCount}/${MAX_BACKGROUND_TARGET_RETRIES}`);
        break;
      }
      case 'fail': {
        this.failedTargets.add(target.key);
        if (!this.sweepDiagnostics.failedAfterRetry.includes(target.key)) {
          this.sweepDiagnostics.failedAfterRetry.push(target.key);
        }
        const diag = captureTargetFailureDiagnostics({
          targetKey: target.key,
          compactContract,
          workerResult,
          fingerprint,
          calibrationFingerprint,
          baseDesignFingerprint: targetBaseDesignFingerprint,
          foregroundTargetKey: this.foregroundTargetKey,
          retryCount: decision.retryCount,
          cancelled: this.cancelled,
          failureReason,
        });
        this.sweepDiagnostics.failures.push(diag);
        safeConsole.warn("p14-bg", formatDiagnosticLine(diag));
        break;
      }
      case 'discard': {
        // Cancellation or fingerprint change — not a failure. Do not retry
        // the old target against a changed design; the foreground selected
        // target must recalculate first.
        safeConsole.log("p14-bg", `target ${target.key}: discarded (design changed or cancelled)`);
        break;
      }
    }

    /*SP10*/globalThis.__sp10?.("bg-end");/*END10*/this.currentTarget = null;
    this.running = false;
    this.scheduleNext();
  }

  scheduleNext() {
    if (this.cancelled || this.running || this.delayHandle != null || this.idleHandle != null) return;
    // FIX 5: Do not arm the idle timer while a foreground manual Calculate
    // holds the batch. The owner calls resumeAfterForegroundCalculate() to
    // restart the sweep after the manual calculation completes.
    if (this.foregroundCalculateInProgress) return;
    // A completed result waiting for idle takes precedence over starting a new
    // target — let the completion timer drive, then scheduleNext continues.
    if (this.pendingCompletion) {
      this.armCompletionProcessTimer();
      return;
    }
    // Use the existing interaction deadline and browser idle time once.
    // An adjacent choice and a warm serial continuation need no second
    // sleep. Keep backoff on errors and non-idle-capable browsers.
    const now = Date.now();
    const idleWait = Math.max(0, getIdleResumeDeadline() - now);
    const canYield = typeof window !== "undefined" && typeof window.requestIdleCallback === "function";
    const wait = canYield && !this.retryCounts.size && !this.failedTargets.size
      ? idleWait : Math.max(BACKGROUND_IDLE_DELAY_MS, idleWait);
    // A real quiet period separates heavy jobs. Once elapsed, prefer the
    // browser's idle scheduler so speculative work only starts when the main
    // thread has room; the timeout prevents the family from starving forever.
    this.delayHandle = setTimeout(() => {
      this.delayHandle = null;
      if (this.cancelled) return;
      if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        this.idleHandle = window.requestIdleCallback(() => {
          this.idleHandle = null;
          this.runNext();
        }, { timeout: BACKGROUND_IDLE_TIMEOUT_MS });
      } else {
        this.runNext();
      }
    }, wait);
  }

  cancelScheduledStart() {
    if (this.delayHandle != null) {
      clearTimeout(this.delayHandle);
      this.delayHandle = null;
    }
    if (this.idleHandle != null && typeof window !== "undefined" && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(this.idleHandle);
      this.idleHandle = null;
    }
  }

  terminateWorker() {
    if (this.worker) { this.worker.terminate(); this.worker = null; }
  }

  // Keep already prepared alternatives usable while the electronic plan is
  // deciding whether this bank will be replaced. Never write the superseded
  // bank in front of the foreground save. Unmount still explicitly flushes.
  flushSettledFamily() {
    const { projectId, versionId, currentBaseDesignFingerprint: base } = this;
    if (!projectId || !base || this.releaseFamilyWait) return;
    const busy = () => ["calculating", "optimising", "applying", "recalculating", "publishing"]
      .includes(getOptimiseWorkflowState(projectId, versionId).status);
    const flush = () => {
      if (getTargetBankIdentity(projectId, versionId)?.baseDesignFingerprint === base)
        flushTargetCachePersistence(projectId, versionId);
    };
    if (!busy()) return flush();
    this.releaseFamilyWait = subscribeOptimiseWorkflow(() => {
      if (busy()) return;
      this.releaseFamilyWait();
      this.releaseFamilyWait = null;
      flush();
    });
  }

  cancel({ superseded = false } = {}) {
    if (superseded && this.releaseFamilyWait) {
      this.releaseFamilyWait();
      this.releaseFamilyWait = null;
    }
    if (this.cancelled) return;
    const projectId = this.projectId;
    this.cancelled = true;
    this.cancelScheduledStart();
    if (this.completionProcessHandle != null) {
      clearTimeout(this.completionProcessHandle);
      this.completionProcessHandle = null;
    }
    this.clearWorkerWatchdog();
    this.pendingCompletion = null;
    this.terminateWorker();
    this.queue = [];
    this.running = false;
    this.currentTarget = null;
    this.foregroundCalculateInProgress = false;
    pauseP14AnalysisJob(projectId, this.versionId, { baseDesignFingerprint: this.currentBaseDesignFingerprint });
    // Completed background targets remain memory-first, then flush as one
    // snapshot when a sweep is interrupted by foreground/user work.
    // A changed design will replace the single bank. Keep the old one dirty
    // in memory for restore/navigation, without writing over the new result.
    if (projectId && !superseded) this.flushSettledFamily();
  }

  isRunning() { return this.running; }

  // FIX 1: Durable active-work predicate. Returns true when ANY of:
  //   - worker is actively executing (this.running)
  //   - queue contains targets waiting to be processed
  //   - delayed-start timer is armed (this.delayHandle)
  //   - idle/resume timer is armed (this.idleHandle)
  //   - pending completion exists (worker finished, waiting for idle to process)
  //   - foreground-calculate pause holds the batch (will resume after manual calc)
  //
  // This is the sole authority for "does the scheduler own a valid batch?".
  // The React owner must NOT cancel when this returns true — the batch is
  // still alive even if no worker is actively running.
  hasActiveBatchWork() {
    return this.running
      || this.queue.length > 0
      || this.delayHandle != null
      || this.idleHandle != null
      || !!this.pendingCompletion
      || this.foregroundCalculateInProgress;
  }

  // FIX 5: Pause the background sweep for a foreground manual Calculate.
  // Terminates the current worker, preserves the queue and batch intent, and
  // sets a flag that prevents scheduleNext() from arming the idle timer.
  // The owner must call resumeAfterForegroundCalculate() after the manual
  // calculation completes to restart the background sweep.
  pauseForForegroundCalculate() {
    this.cancelScheduledStart();
    if (this.completionProcessHandle != null) {
      clearTimeout(this.completionProcessHandle);
      this.completionProcessHandle = null;
    }
    this.clearWorkerWatchdog();
    const interruptedTarget = this.currentTarget;
    const interruptedFingerprint = this.currentBaseDesignFingerprint;
    this.terminateWorker();
    this.currentTarget = null;
    this.running = false;
    this.foregroundCalculateInProgress = true;
    // Publish "paused" status so the UI shows "Paused — N of 8 prepared".
    publishP14AnalysisProgress(this.projectId, this.versionId, {
      baseDesignFingerprint: this.currentBaseDesignFingerprint,
      status: "paused",
      activeTargetKey: null,
      activeStartedAtMs: null,
    });
    if (this.pendingCompletion) {
      // Hold the pending completion — it will be processed after resume.
      return;
    }
    if (interruptedTarget) {
      requeueInterruptedTargetOnSoftPause({
        queue: this.queue, target: interruptedTarget,
        targetBaseDesignFingerprint: interruptedFingerprint,
        currentBaseDesignFingerprint: this.currentBaseDesignFingerprint,
        projectId: this.projectId,
        versionId: this.versionId,
        pendingCompletionTargetKey: this.pendingCompletion?.target?.key ?? null,
      });
    }
    // Do NOT call scheduleNext() — wait for explicit resume.
  }

  // FIX 5: Resume the background sweep after a foreground manual Calculate
  // completed. Clears the pause flag and re-arms the scheduler.
  resumeAfterForegroundCalculate() {
    this.foregroundCalculateInProgress = false;
    if (this.cancelled) return;
    if (this.pendingCompletion) {
      this.armCompletionProcessTimer();
      return;
    }
    if (!this.running && this.queue.length > 0) {
      this.scheduleNext();
    }
  }
}

let globalScheduler = null;
export function getP14TargetBackgroundScheduler() {
  if (!globalScheduler) globalScheduler = new P14TargetBackgroundScheduler();
  return globalScheduler;
}