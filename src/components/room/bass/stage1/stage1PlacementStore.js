// stage1PlacementStore.js
// Controller for Stage 1 placement search.
// Owns: worker lifecycle, generation ID, fingerprint, cancellation, memory cache.
// Fixes the worker backlog issue: rapid geometry changes terminate obsolete workers.

import { STAGE1_START_DELAY_MS, STAGE1_DEBOUNCE_MS } from "./stage1Constants";
import { bassCacheKey } from "../bassCacheKey";

const listeners = new Set();
const memoryByProject = new Map();

// Worker bookkeeping can arrive in bursts. Update counters immediately for
// the watchdog, but batch diagnostics-only UI notifications. A genuine search
// count, phase or terminal state always flushes the latest snapshot immediately.
let diagnosticsTimer = null;
function notify() {
  if (diagnosticsTimer !== null) clearTimeout(diagnosticsTimer);
  diagnosticsTimer = null;
  listeners.forEach((l) => l());
}

function emptyState(projectId, versionId) {
  return {
    projectId: bassCacheKey(projectId, versionId),
    status: "idle",
    fingerprint: null,
    one_sub_result: null,
    two_sub_result: null,
    three_sub_result: null,
    four_sub_result: null,
    errorMessage: null,
    isUpdating: false,
    searchProgress: null,
    workerStarted: 0,
    completedAtMs: null,
    hydratedFromCache: false,
  };
}

function getMemory(projectId, versionId) {
  const key = bassCacheKey(projectId, versionId);
  if (!memoryByProject.has(key)) memoryByProject.set(key, emptyState(projectId, versionId));
  return memoryByProject.get(key);
}

function setMemory(projectId, versionId, patch, diagnosticsOnly = false) {
  const key = bassCacheKey(projectId, versionId);
  const prev = memoryByProject.get(key) || emptyState(projectId, versionId);
  const next = { ...prev, ...patch };
  memoryByProject.set(key, next);
  if (diagnosticsOnly) {
    diagnosticsTimer ??= setTimeout(notify, 250);
  } else notify();
  return next;
}

export function getStage1State(projectId, versionId) {
  return getMemory(projectId, versionId);
}

export function updateRecoveredBucket(projectId, versionId, fingerprint, field, previous, bucket) {
  const state = getMemory(projectId, versionId);
  if (state.status === "complete" && state.fingerprint === fingerprint && state[field] === previous) {
    setMemory(projectId, versionId, { [field]: bucket });
  }
}

export function subscribeStage1(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Publish a hydrated cache result as the live state (reopen path).
 */
export function publishHydratedStage1(projectId, versionId, fingerprint, results) {
  return setMemory(projectId, versionId, {
    status: "complete",
    fingerprint,
    one_sub_result: results?.one_sub_result || null,
    two_sub_result: results?.two_sub_result || null,
    three_sub_result: results?.three_sub_result || null,
    four_sub_result: results?.four_sub_result || null,
    errorMessage: null,
    isUpdating: false,
    searchProgress: null,
    hydratedFromCache: true,
    completedAtMs: Date.now(),
  });
}

export function markStage1Updating(projectId, versionId, fingerprint, ownerRequestId = null) {
  return setMemory(projectId, versionId, {
    status: "updating",
    fingerprint,
    ownerRequestId,
    isUpdating: true,
    errorMessage: null,
    searchProgress: null,
    hydratedFromCache: false,
    runtimeDiagnostics: { scheduledAtMs: Date.now(), jobsPosted: 0, jobsCompleted: 0, jobsFailed: 0, workersReady: 0, events: [] },
  });
}

export function publishStage1Complete(projectId, versionId, fingerprint, results) {
  return setMemory(projectId, versionId, {
    status: "complete",
    fingerprint,
    one_sub_result: results?.one_sub_result || null,
    two_sub_result: results?.two_sub_result || null,
    three_sub_result: results?.three_sub_result || null,
    four_sub_result: results?.four_sub_result || null,
    errorMessage: null,
    isUpdating: false,
    searchProgress: null,
    hydratedFromCache: false,
    completedAtMs: Date.now(),
  });
}

export function markStage1Idle(projectId, versionId) {
  return setMemory(projectId, versionId, {
    status: "idle",
    fingerprint: null,
    isUpdating: false,
    searchProgress: null,
    errorMessage: null,
  });
}

export function markStage1Error(projectId, versionId, fingerprint, errorMessage) {
  return setMemory(projectId, versionId, {
    status: "error",
    fingerprint,
    isUpdating: false,
    searchProgress: null,
    errorMessage,
  });
}

function markStage1Stopped(request, outcome) {
  if (!request) return;
  setMemory(request.projectId, request.versionId, {
    status: outcome === "superseded" || outcome === "request-fingerprint-stale" ? "stale" : "cancelled",
    fingerprint: request.fingerprint,
    isUpdating: false,
    searchProgress: null,
    errorMessage: null,
  });
}

function isRecommendationOwner(ownerRequestId) {
  return typeof ownerRequestId === "string" && ownerRequestId.startsWith("bda-rec:");
}

// ── Worker controller ───────────────────────────────────────────────────

export class Stage1PlacementController {
  constructor() {
    this.worker = null;
    this.activeRequest = null;
    this.requestSequence = 0;
    this.timer = null;
    this.pendingRequest = null;
    this.debounceMs = STAGE1_DEBOUNCE_MS;
    this.startDelayMs = STAGE1_START_DELAY_MS;
  }

  getSnapshot = () => this.state;
  subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

  /**
   * Schedule a Stage 1 search. Cancels any existing pending/active search.
   * Debounces rapid geometry changes.
   */
  schedule({ projectId, versionId, fingerprint, payload, delay, scopeQuantity = null, recommendationQuantities = null, ownerRequestId = null }) {
    const current = getMemory(projectId, versionId);
    const request = this.activeRequest || this.pendingRequest;
    const sameWork = !!fingerprint && current.status === "updating"
      && request?.projectId === projectId && request.versionId === versionId
      && request.fingerprint === fingerprint;
    if (sameWork && current.ownerRequestId === ownerRequestId) return;
    // The automatic recommendation request identity also carries product and P14
    // inputs that Stage 1 does not depend on. Same geometry fingerprint, same
    // kind of owner: the running search is still valid, so hand it to the new
    // request identity instead of cancelling and restarting it.
    if (sameWork && isRecommendationOwner(current.ownerRequestId) && isRecommendationOwner(ownerRequestId)) {
      setMemory(projectId, versionId, { ownerRequestId });
      return;
    }

    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.cancelActive("superseded");

    if (!fingerprint) {
      markStage1Idle(projectId, versionId);
      return;
    }

    markStage1Updating(projectId, versionId, fingerprint, ownerRequestId);

    const waitMs = Number.isFinite(delay) ? delay : this.startDelayMs;
    if (import.meta.env?.DEV) console.info('[stage1-schedule]', Date.now(), waitMs, fingerprint);
    this.pendingRequest = { projectId, versionId, fingerprint };
    this.timer = setTimeout(() => {
      this.timer = null;
      this.pendingRequest = null;
      const scoped = Number.isFinite(scopeQuantity) ? scopeQuantity : null;
      const rec = Array.isArray(recommendationQuantities) && recommendationQuantities.length > 0
        ? recommendationQuantities.slice().sort((a, b) => a - b) : null;
      this.start({ projectId, versionId, fingerprint, payload: { ...payload, scopeQuantity: scoped, recommendationQuantities: rec }, scopeQuantity: scoped });
    }, waitMs);
  }

  start({ projectId, versionId, fingerprint, payload, scopeQuantity = null }) {
    const requestId = `stage1-${++this.requestSequence}`;
    /*SP10*/globalThis.__sp10?.("s1",requestId);/*END10*/if (import.meta.env?.DEV) console.info("[stage1-dispatch]", Date.now(), requestId, fingerprint);
    this.activeRequest = { requestId, fingerprint, projectId, versionId, scopeQuantity, startedAtMs: performance.now() };

    try {
      if (!this.worker) {
        const worker = new Worker(new URL("./stage1Placement.worker.js", import.meta.url), { type: "module" });
        this.worker = worker;
        worker.onmessage = (event) => {
          if (this.worker === worker) this.handleMessage(event.data || {});
        };
        worker.onerror = (event) => {
          if (this.worker === worker) this.handleError(event?.message || "Worker error", true);
        };
      }

      setMemory(projectId, versionId, { workerRequestId: requestId, workerStarted: Date.now() });
      this.worker.onmessageerror = () => this.handleError("Stage 1 worker message could not be decoded", true);
      this.worker.postMessage({ requestId, generationId: requestId, fingerprint, payload });
    } catch (error) {
      this.handleError(error?.message || String(error), true);
    }
  }

  /**
   * Handle worker messages. Rejects stale results (fingerprint mismatch).
   */
  handleMessage(message) {
    const active = this.activeRequest;
    if (!active || message.requestId !== active.requestId) return; // stale
    if (message.fingerprint !== active.fingerprint) return; // stale fingerprint

    if (message.type === "search_progress") {
      if (import.meta.env?.DEV && (!active.progressAt || performance.now()-active.progressAt > 10000)) {
        active.progressAt = performance.now();
        console.info('[stage1-progress]', Date.now(), active.requestId, message.detail?.evaluatedCount, message.detail?.phase);
      }
      // Genuine completed-evaluation count from the search itself (already throttled).
      const detail = message.detail || {};
      setMemory(active.projectId, active.versionId, {
        searchProgress: { evaluatedCount: Number(detail.evaluatedCount) || 0, phase: detail.phase || null },
      });
      return;
    }

    if (message.type === "progress") {
      const previous = getMemory(active.projectId, active.versionId).runtimeDiagnostics || { events: [] };
      const detail = { ...message.detail, atMs: Date.now() };
      const counters = { job_posted: "jobsPosted", job_complete: "jobsCompleted", job_error: "jobsFailed", worker_ready: "workersReady" };
      const counter = counters[detail.event];
      setMemory(active.projectId, active.versionId, {
        runtimeDiagnostics: { ...previous,
          ...(counter ? { [counter]: (previous[counter] || 0) + 1 } : {}),
          lastProgressAtMs: detail.atMs,
          ...(detail.event === "job_complete" ? { lastCompletedJobAtMs: detail.atMs } : {}),
          events: [...(previous.events || []), detail].slice(-24),
        },
      }, true);
      return;
    }

    if (message.type === "cancelled") {
      this.activeRequest = null;
      markStage1Stopped(active, "cancelled");
      return;
    }

    if (message.type === "error") {
      this.handleError(message.error);
      return;
    }

    if (message.type === "complete") {
      this.activeRequest = null;
      // Timing record for validation: worker start and completion for this run.
      /*SP10*/globalThis.__sp10?.("s1done",active.requestId);/*END10*/console.info("[stage1-timing]", JSON.stringify({ fingerprint: String(active.fingerprint).slice(0, 25), workerRunMs: Math.round(performance.now() - active.startedAtMs) }));
      publishStage1Complete(active.projectId, active.versionId, active.fingerprint, message.result?.results || null);
      // A selected-quantity result is partial: never persisted as the all-quantity study.
      if (!active.scopeQuantity) this.persist(active.projectId, active.versionId, active.fingerprint, message.result?.results);
    }
  }

  handleError(errorMessage, retireWorker = false) {
    if (retireWorker && this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    const active = this.activeRequest;
    if (!active) return;
    this.activeRequest = null;
    markStage1Error(active.projectId, active.versionId, active.fingerprint, errorMessage);
  }

  /**
   * Cancel the active worker and pending timer.
   */
  cancelActive(outcome = "cancelled") {
    const request = this.activeRequest || this.pendingRequest;
    this.pendingRequest = null;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.worker && this.activeRequest) {
      // Send cancel message to worker
      try {
        this.worker.postMessage({ type: "cancel", requestId: this.activeRequest.requestId });
      } catch { /* ignore */ }
      // Terminate the worker — guarantees no stale CPU work
      this.worker.terminate();
      this.worker = null;
    }
    this.activeRequest = null;
    markStage1Stopped(request, outcome);
  }

  /**
   * Persist results to DB (async, non-blocking).
   */
  async persist(projectId, versionId, fingerprint, results) {
    if (!projectId || projectId === "free" || !results) return;
    try {
      const { syncStage1PlacementCache } = await import("./stage1PlacementPersistence");
      await syncStage1PlacementCache(projectId, versionId, fingerprint, results, null);
    } catch (error) {
      // Persistence is diagnostic; keep the calculation in memory.
      console.warn("Placement cache", error?.persistenceOutcome || "outcome_unverified", error?.message);
    }
  }

  dispose() {
    this.cancelActive("disposed");
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

export const stage1PlacementController = new Stage1PlacementController();