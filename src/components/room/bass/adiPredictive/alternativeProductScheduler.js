// alternativeProductScheduler.js — ADI Stage C predictive preparation.
//
// Runs AFTER the selected result and the selected product's objective family
// are prepared. It works through the ordered alternative plan one job at a
// time, only when the application is idle, and stores each verified result in
// the bounded alternative cache. It never publishes, never changes a product,
// a position or any authoritative evidence, and never touches localStorage or
// the target bank.
//
// Yielding: any meaningful interaction cancels the in-flight job and requeues
// it at the front; higher-priority owner work (manual calculation, Stage 2,
// recommendations, saving) holds the queue; a design change discards it.

import { subscribe as subscribeUserInteraction, isUserInteracting, getIdleResumeDeadline } from "@/components/state/userInteractionStore";
import { safeConsole } from "@/components/utils/safeConsole";
import { selectAlternativeModels, buildAlternativePlan, promoteAlternativeJob } from "./alternativeProductPlan";
import { buildAlternativeDesignContext, listSubwooferCandidates, currentSubwooferModelKeys, positionlessIdentity } from "./alternativeDesignContext";
import { classifyMovement, shouldRetainBackgroundQueue, snapshotGeometry } from "./movementTolerance";
import { createJobHandle, runAlternativeJob } from "./alternativeJobRunner";
import { setAlternativeResult, hasAlternativeResult, retainOnlyAlternativeIdentities, clearAlternativeResults } from "./alternativeResultCache";

const IDLE_DELAY_MS = 1500;
const IDLE_TIMEOUT_MS = 3000;
const MAX_JOB_FAILURES = 1;

/** Geometry (for cumulative movement) and positionless identity of a live design. */
function describeDesign(live) {
  return {
    geometry: snapshotGeometry({ seatingPositions: live?.seatingPositions, sources: live?.sources, rspPosition: live?.rspPosition }),
    identity: positionlessIdentity(live?.fingerprintInputs),
  };
}

export class AlternativeProductScheduler {
  constructor({ runJob = runAlternativeJob } = {}) {
    this.runJob = runJob;
    this.reset();
    // Measured counts only: nothing here is an estimate.
    this.stats = {
      completed: 0, failed: 0, interrupted: 0, totalMs: 0, maxContractBlockMs: 0,
      planned: 0, retainedPlans: 0, replans: 0, duplicateCompletions: 0,
    };
    this._unsubscribe = subscribeUserInteraction(() => this.onInteraction());
    this.statusRevision = 0;           // bumps whenever the in-flight job starts or ends
    this.statusListeners = new Set();
  }

  /** Subscription for the one in-flight signal the owner needs (see isEquivalentInFlight). */
  subscribeStatus = (listener) => { this.statusListeners.add(listener); return () => this.statusListeners.delete(listener); };
  getStatusRevision = () => this.statusRevision;
  notifyStatus() {
    this.statusRevision += 1;
    this.statusListeners.forEach((listener) => { try { listener(); } catch { /* non-fatal */ } });
  }

  /**
   * True while the job already being calculated IS the designer's requested result
   * (same exact design identity and objective). The owner then waits for it instead of
   * starting a duplicate; the wait ends the moment the job finishes, fails or is interrupted.
   */
  isEquivalentInFlight(baseDesignFingerprint, targetKey) {
    return this.running && !!this.currentJob && !!this.currentContext
      && this.currentJob.targetKey === targetKey
      && this.currentContext.baseDesignFingerprint === baseDesignFingerprint;
  }

  reset() {
    this.scope = null;            // { projectId, versionId, baseDesignFingerprint }
    this.anchor = null;           // { geometry, identity } of the last completed calculation (or the plan)
    this.lastMovement = null;     // classification of the latest baseline change
    this.plan = [];               // the full ordered plan; the queue is what is still due
    this.queue = [];
    this.live = null;
    this.allTargets = [];
    this.alternatives = new Map(); // modelKey -> design context (lazy)
    this.failures = new Map();
    this.handle = null;
    this.currentJob = null;
    this.currentContext = null;
    this.running = false;
    this.held = false;
    this.timer = null;
    this.idleHandle = null;
    this.generation = 0;
  }

  hasWork() { return this.running || this.queue.length > 0 || this.timer != null || this.idleHandle != null; }

  /** Plan (or keep) the predictive queue for the current design. Idempotent per design. */
  schedule({ projectId, versionId, baseDesignFingerprint, foregroundTargetKey, allTargets, live }) {
    const sameDesign = this.scope && this.scope.projectId === projectId && this.scope.versionId === versionId
      && this.scope.baseDesignFingerprint === baseDesignFingerprint;
    this.live = live; // the freshest identical-design inputs; arrays are shared, not copied
    if (sameDesign) {
      if (this.foregroundTargetKey !== foregroundTargetKey) {
        // The designer changed the objective: the alternatives for the newly requested
        // objective now lead the plan (results already prepared are skipped when run).
        const models = [...new Set(this.plan.map((job) => job.modelKey))];
        this.plan = buildAlternativePlan({ alternativeModelKeys: models, foregroundTargetKey, allTargets });
        this.queue = this.plan.slice();
        this.stats.reprioritised = (this.stats.reprioritised || 0) + 1;
      }
      this.foregroundTargetKey = foregroundTargetKey;
      if (!this.hasWork() && !this.held) this.armNext();
      return this.queue.length;
    }
    const previous = this.scope;
    const now = describeDesign(live);
    // Cumulative movement is measured from the geometry of the last completed
    // calculation. A small pure movement keeps the plan and its order; the exact
    // results are still recalculated for the new geometry (identities are exact).
    const movement = previous && previous.projectId === projectId && previous.versionId === versionId && this.anchor
      ? classifyMovement(this.anchor.geometry, now.geometry, {
        sameIdentity: !!now.identity && this.anchor.identity === now.identity && foregroundTargetKey === this.foregroundTargetKey,
      })
      : null;
    if (movement && shouldRetainBackgroundQueue(movement)) {
      this.lastMovement = movement;
      this.interrupt();
      this.clearTimers();
      this.generation += 1;
      this.scope = { projectId, versionId, baseDesignFingerprint };
      this.alternatives = new Map(); // contexts derive from the new live geometry
      this.failures = new Map();
      // Earlier completions belong to the old exact geometry: the whole plan is due again, in order.
      this.queue = this.plan.slice();
      this.stats.retainedPlans += 1;
      this.discardObsolete();
      this.armNext();
      return this.queue.length;
    }
    this.cancel();
    // A different project/version never keeps another scope's results; a moved
    // baseline of the same version keeps only identities still reachable from it.
    if (previous && (previous.projectId !== projectId || previous.versionId !== versionId)) clearAlternativeResults(previous.projectId, previous.versionId);
    this.scope = { projectId, versionId, baseDesignFingerprint };
    this.anchor = now;
    this.lastMovement = movement;
    this.live = live;
    this.allTargets = allTargets;
    this.foregroundTargetKey = foregroundTargetKey;
    const models = selectAlternativeModels({ currentModelKeys: currentSubwooferModelKeys(live.sources), candidates: listSubwooferCandidates() });
    this.plan = buildAlternativePlan({ alternativeModelKeys: models, foregroundTargetKey, allTargets });
    this.queue = this.plan.slice();
    this.stats.planned += 1;
    if (previous) this.stats.replans += 1;
    this.discardObsolete();
    this.armNext();
    return this.queue.length;
  }

  /** Release every prepared result that no alternative of the current baseline can match. */
  discardObsolete() {
    if (!this.scope) return 0;
    const models = [...new Set(this.queue.map((job) => job.modelKey))];
    const identities = models.map((modelKey) => this.contextFor(modelKey)?.baseDesignFingerprint).filter(Boolean);
    // The selected design's own identity stays: a designer who just chose a prepared
    // product may still switch objective and find its prepared result.
    identities.push(this.scope.baseDesignFingerprint);
    return retainOnlyAlternativeIdentities(this.scope.projectId, this.scope.versionId, identities);
  }

  /**
   * The design is not ready for preparation (calculating, moving, changing product).
   * Work pauses and the plan and anchor are kept; if the baseline has already moved
   * on, results prepared for the old baseline are released immediately, except results
   * for the design now requested. A job already calculating exactly the requested result
   * is left to finish (reused, not duplicated); anything else yields at once.
   */
  suspend(baseDesignFingerprint, targetKey) {
    if (!this.scope) return;
    if (baseDesignFingerprint && this.isEquivalentInFlight(baseDesignFingerprint, targetKey)) {
      this.held = true;
      this.clearTimers();
    } else {
      this.hold();
    }
    if (baseDesignFingerprint && baseDesignFingerprint !== this.scope.baseDesignFingerprint) {
      retainOnlyAlternativeIdentities(this.scope.projectId, this.scope.versionId, [baseDesignFingerprint]);
    }
  }

  contextFor(modelKey) {
    if (!this.alternatives.has(modelKey)) this.alternatives.set(modelKey, buildAlternativeDesignContext(this.live, modelKey));
    return this.alternatives.get(modelKey);
  }

  /** The designer chose (or is hovering toward) this result: prepare it next. */
  promote({ modelKey, targetKey }) {
    this.queue = promoteAlternativeJob(this.queue, { modelKey, targetKey });
    if (!this.running && !this.held) this.armNext();
  }

  hold() { this.held = true; this.interrupt(); this.clearTimers(); }
  release() { this.held = false; if (this.scope && !this.running) this.armNext(); }

  onInteraction() {
    if (!this.hasWork()) return;
    this.interrupt();
    this.clearTimers();
    if (this.queue.length && !this.held) this.armNext();
  }

  interrupt() {
    if (!this.running || !this.handle) return;
    const job = this.currentJob;
    this.generation += 1; // the in-flight result is now obsolete
    this.handle.cancel();
    this.handle = null;
    this.running = false;
    this.stats.interrupted += 1;
    this.currentJob = null;
    this.currentContext = null;
    if (job) this.queue.unshift(job);
    this.notifyStatus();
  }

  clearTimers() {
    if (this.timer != null) { clearTimeout(this.timer); this.timer = null; }
    if (this.idleHandle != null && typeof window !== "undefined" && window.cancelIdleCallback) { window.cancelIdleCallback(this.idleHandle); }
    this.idleHandle = null;
  }

  armNext() {
    if (this.running || this.held || this.timer != null || this.idleHandle != null || !this.queue.length) return;
    const wait = Math.max(IDLE_DELAY_MS, getIdleResumeDeadline() - Date.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      const go = () => { this.idleHandle = null; this.runNext(); };
      if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        this.idleHandle = window.requestIdleCallback(go, { timeout: IDLE_TIMEOUT_MS });
      } else go();
    }, wait);
  }

  whenIdle() {
    return new Promise((resolve) => {
      const check = () => (isUserInteracting() || (typeof document !== "undefined" && document.hidden)
        ? setTimeout(check, Math.max(100, getIdleResumeDeadline() - Date.now() + 20))
        : resolve());
      check();
    });
  }

  async runNext() {
    if (this.running || this.held || !this.scope) return;
    if (isUserInteracting() || (typeof document !== "undefined" && document.hidden)) { this.armNext(); return; }
    // Skip results already prepared for the exact alternative design.
    while (this.queue.length) {
      const next = this.queue[0];
      const context = this.contextFor(next.modelKey);
      if (!context || hasAlternativeResult(this.scope.projectId, this.scope.versionId, context.baseDesignFingerprint, next.targetKey)) this.queue.shift();
      else break;
    }
    if (!this.queue.length) return;
    const job = this.queue.shift();
    const context = this.contextFor(job.modelKey);
    const target = this.allTargets.find((item) => item.key === job.targetKey);
    if (!context || !target) { this.armNext(); return; }
    this.running = true;
    this.currentJob = job;
    this.currentContext = context;
    this.notifyStatus();
    this.handle = createJobHandle();
    const generation = ++this.generation;
    const scope = this.scope;
    const started = Date.now();
    const anchorAtStart = describeDesign(this.live);
    const outcome = await this.runJob({ live: this.live, alternative: context, target, whenIdle: () => this.whenIdle(), handle: this.handle });
    if (generation !== this.generation) return; // interrupted or superseded: result is obsolete
    this.running = false;
    this.handle = null;
    this.currentJob = null;
    this.currentContext = null;
    if (outcome.status === "ok") {
      this.anchor = anchorAtStart; // the geometry of the last completed calculation
      if (hasAlternativeResult(scope.projectId, scope.versionId, context.baseDesignFingerprint, job.targetKey)) this.stats.duplicateCompletions += 1;
      setAlternativeResult({ projectId: scope.projectId, versionId: scope.versionId, baseDesignFingerprint: context.baseDesignFingerprint, targetKey: job.targetKey, modelKey: job.modelKey, contract: outcome.contract, limited: outcome.limited });
      this.stats.completed += 1;
      this.stats.totalMs += Date.now() - started;
      this.stats.maxContractBlockMs = Math.max(this.stats.maxContractBlockMs, outcome.timings.contractMs || 0);
      safeConsole.log("adi-alternatives", `${job.modelKey} ${job.targetKey}: prepared in ${outcome.timings.totalMs} ms`);
    } else if (outcome.status === "failed") {
      const count = (this.failures.get(job.id) || 0) + 1;
      this.failures.set(job.id, count);
      this.stats.failed += 1;
      if (count <= MAX_JOB_FAILURES) this.queue.push(job);
      safeConsole.warn("adi-alternatives", `${job.modelKey} ${job.targetKey}: ${outcome.reason || "failed"}`);
    }
    this.notifyStatus(); // after the result (if any) is stored, so a waiting owner reuses it
    this.armNext();
  }

  /** Stop all work and drop the queue. Prepared results stay until pruned by the next plan. */
  cancel() {
    this.generation += 1;
    if (this.handle) this.handle.cancel();
    this.clearTimers();
    const wasRunning = this.running;
    this.reset();
    if (wasRunning) this.notifyStatus();
  }

  /** Leaving the design (navigation / project change): release every prepared result too. */
  dispose() {
    const scope = this.scope;
    this.cancel();
    if (scope) clearAlternativeResults(scope.projectId, scope.versionId);
  }
}

let shared = null;
export function getAlternativeProductScheduler() {
  if (!shared) shared = new AlternativeProductScheduler();
  return shared;
}