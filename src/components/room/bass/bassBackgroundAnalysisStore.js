// Shared Phase 4 lifecycle for the existing detailed product-aware optimiser worker.
// ════════════════════════════════════════════════════════════════════
// ARCHITECTURAL INVARIANT — OPTIMISER CACHE
// ════════════════════════════════════════════════════════════════════
//
// Purpose:
//   Store engineering results (EQ filter banks, P14/P18/P19/P20
//   metrics, operating level, global trim, candidate selections,
//   recommendations).
//
// Keyed by:
//   calibrationFingerprint (includes geometry + product + house-curve
//   + P14/P18 target identity). This ensures a design-objective change
//   (e.g. P14 L1→L2) correctly invalidates the cache and forces an
//   optimiser re-run.
//
// MUST NEVER BE REUSED WHEN THE DESIGN OBJECTIVE CHANGES:
//   A P14/P18 target change alters the optimiser's objective function.
//   Returning a cached result computed for a different target would
//   present stale EQ filters and stale RP22 grades as if they were
//   calculated for the new target — a silent correctness violation.
//
// DO NOT MERGE this cache with the Room Physics Cache
// (roomPhysicsCache.js). The two caches hold fundamentally different
// quantities with OPPOSITE invalidation semantics:
//   - Optimiser Cache:     invalidated by P14/P18/product/house-curve
//                          change (includes geometry).
//   - Room Physics Cache:  invalidated by geometry change ONLY; survives
//                          a P14/P18-only change so room physics is not
//                          re-simulated.
// Merging them would either falsely reuse stale EQ on a P14 change, or
// falsely re-run room physics on a P14-only change.
// ════════════════════════════════════════════════════════════════════
//
// The controller owns scheduling, race rejection and the bounded memory cache;
// acoustic calculation and candidate selection remain in their existing modules.
import {
  BASS_OPTIMISER_POOL_PROPERTY,
  BASS_OPTIMISER_VERSIONS,
  bassOptimiserVersionSignature,
  describeOptimiserCompatibility,
  validateOptimiserVersions,
} from "./bassOptimiserWorkerProtocol";
import { validateCachedBassResult } from "./bassResultAuthority";
import { recordDiagStage } from "./bassDiagTokenTrace";
import { bassCacheKey } from "./bassCacheKey";

export const BASS_BACKGROUND_SCHEMA_VERSION = bassOptimiserVersionSignature();
export const BASS_BACKGROUND_DEBOUNCE_MS = 1000;
export const BASS_BACKGROUND_CACHE_LIMIT = 3;
export const BASS_HEARTBEAT_STALL_MS = 15000;
export const BASS_TERMINAL_WATCHDOG_MS = 180000;

const IDENTITY_FIELDS = ["fingerprint", "geometryFingerprint", "productFingerprint", "calibrationFingerprint", "protocolVersion", "poolVersion", "engineVersion", "resultSchemaVersion", "metricSchemaVersion", "canonicalPriorityMode", "selectedP14TargetDb", "p14TargetBasis", "p14TargetLevel", "selectedP14RequiredExtensionHz", "p18TargetBasis", "selectedP18RequiredExtensionHz"];
const identityMismatch = (requested, returned) => IDENTITY_FIELDS.find((field) => requested?.[field] !== returned?.[field]) || null;

const nowDefault = () => Date.now();
export const defaultSetTimer = (callback, delay) => globalThis.setTimeout(callback, delay);
export const defaultClearTimer = (timerId) => globalThis.clearTimeout(timerId);

export function createBackgroundState() {
  return {
    schemaVersion: BASS_BACKGROUND_SCHEMA_VERSION,
    status: "idle",
    currentCalibrationFingerprint: null,
    currentJobFingerprint: null,
    resultFingerprint: null,
    queuedAtMs: null,
    startedAtMs: null,
    completedAtMs: null,
    elapsedMs: null,
    cacheStatus: "none",
    cacheRejectionReason: null,
    errorMessage: null,
    previousResultStale: false,
    progressStage: null,
    progress: null,
    activeJobId: null,
    terminalOutcome: null,
    lastHeartbeatAtMs: null,
    lastHeartbeatAgeMs: null,
    stalled: false,
    workerStatus: "idle",
    requestIdentity: null,
    returnedIdentity: null,
    returnedFingerprint: null,
    replacementRunCount: 0,
    lifecycleTrace: [],
    result: null,
    staleResult: null,
  };
}

export class BassAnalysisLruCache {
  constructor(limit = BASS_BACKGROUND_CACHE_LIMIT, schemaVersion = BASS_BACKGROUND_SCHEMA_VERSION) {
    this.limit = limit;
    this.schemaVersion = schemaVersion;
    this.entries = new Map();
  }
  read(fingerprint, validator = validateCachedBassResult) {
    const entry = this.entries.get(fingerprint);
    if (!entry) return { result: null, status: "miss", reason: null };
    if (entry.schemaVersion !== this.schemaVersion) {
      this.entries.delete(fingerprint);
      return { result: null, status: "rejected-stale", reason: "cache-schema-version-mismatch" };
    }
    const validation = validator ? validator(entry.result, { fingerprint }) : { valid: true };
    if (!validation.valid) {
      this.entries.delete(fingerprint);
      return { result: null, status: "rejected-stale", reason: validation.message || validation.reason || "incompatible-result" };
    }
    this.entries.delete(fingerprint);
    this.entries.set(fingerprint, entry);
    return { result: entry.result, status: "hit", reason: null };
  }
  get(fingerprint) {
    return this.read(fingerprint, null).result;
  }
  set(fingerprint, result) {
    if (!fingerprint || !result) return;
    this.entries.delete(fingerprint);
    this.entries.set(fingerprint, { schemaVersion: this.schemaVersion, result });
    while (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value);
  }
  clear() { this.entries.clear(); }
  keys() { return Array.from(this.entries.keys()); }
}

export class BassBackgroundAnalysisController {
  constructor({ workerFactory, debounceMs = BASS_BACKGROUND_DEBOUNCE_MS, now = nowDefault, setTimer = defaultSetTimer, clearTimer = defaultClearTimer, cache } = {}) {
    this.workerFactory = workerFactory;
    this.debounceMs = debounceMs;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.cache = cache || new BassAnalysisLruCache();
    this.state = createBackgroundState();
    this.listeners = new Set();
    this.timer = null;
    this.heartbeatTimer = null;
    this.terminalTimer = null;
    this.worker = null;
    this.activeRequest = null;
    this.pending = null;
    this.requestSequence = 0;
    this.manualAuthorityFingerprint = null;
    this.protocolSignature = bassOptimiserVersionSignature();
  }

  getSnapshot = () => this.state;
  subscribe = (listener) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  _versionedCacheKey(fingerprint) {
    return `${bassCacheKey(this._projectId, this._versionId)}::${fingerprint}`;
  }
  emit(patch) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  stage(name, extra = {}, patch = {}) {
    const atMs = this.now();
    this.emit({
      ...patch,
      progressStage: name,
      lastHeartbeatAtMs: atMs,
      lastHeartbeatAgeMs: 0,
      stalled: false,
      lifecycleTrace: [...this.state.lifecycleTrace, { stage: name, atMs, ...extra }],
    });
  }
  clearQueuedTimer() {
    if (this.timer != null) this.clearTimer(this.timer);
    this.timer = null;
  }
  clearWorkerTimers() {
    if (this.heartbeatTimer != null) this.clearTimer(this.heartbeatTimer);
    if (this.terminalTimer != null) this.clearTimer(this.terminalTimer);
    this.heartbeatTimer = null;
    this.terminalTimer = null;
  }
  armHeartbeatTimer(requestId) {
    if (this.heartbeatTimer != null) this.clearTimer(this.heartbeatTimer);
    this.heartbeatTimer = this.setTimer(() => {
      if (this.activeRequest?.requestId !== requestId) return;
      const age = this.now() - (this.state.lastHeartbeatAtMs || this.activeRequest.startedAtMs);
      this.emit({ stalled: true, lastHeartbeatAgeMs: age });
    }, BASS_HEARTBEAT_STALL_MS);
  }
  terminateWorker() {
    this.clearWorkerTimers();
    if (this.worker) this.worker.terminate();
    this.worker = null;
    this.activeRequest = null;
  }
  cancelActive(outcome = "cancelled") {
    this.clearQueuedTimer();
    if (this.activeRequest) this.stage(`Job ${outcome}`, { jobId: this.activeRequest.requestId, terminalOutcome: outcome });
    this.terminateWorker();
  }
  ensureProtocolCompatibility(versions = BASS_OPTIMISER_VERSIONS) {
    const nextSignature = bassOptimiserVersionSignature(versions);
    if (this.protocolSignature === nextSignature) return false;
    this.protocolSignature = nextSignature;
    this.cancelActive("protocol-replaced");
    this.cache.clear();
    this.pending = null;
    this.emit({ ...createBackgroundState(), replacementRunCount: 0 });
    return true;
  }

  // Observe live design identity without scheduling work. This is the manual
  // authority boundary: geometry/model/target changes may invalidate or cancel
  // an existing result, but they can never queue a replacement calculation.
  observeInputs({ valid, fingerprint, projectId = null, versionId = null }) {
    this._projectId = projectId;
    this._versionId = versionId;
    const nextFingerprint = valid && fingerprint ? fingerprint : null;
    const sameFingerprint = this.state.currentCalibrationFingerprint === nextFingerprint;
    if (sameFingerprint && !this.activeRequest && !this.pending && this.timer == null) {
      return { action: "observed_unchanged" };
    }
    if (sameFingerprint && (this.state.status === "queued" || this.state.status === "calculating")) {
      return { action: "active_request_preserved" };
    }

    const staleResult = this.state.result || this.state.staleResult;
    this.cancelActive("superseded");
    this.pending = null;
    this.manualAuthorityFingerprint = null;
    this.emit({
      status: staleResult ? "stale" : "idle",
      currentCalibrationFingerprint: nextFingerprint,
      currentJobFingerprint: null,
      resultFingerprint: null,
      result: null,
      staleResult,
      previousResultStale: !!staleResult,
      queuedAtMs: null,
      startedAtMs: null,
      completedAtMs: null,
      elapsedMs: null,
      cacheStatus: "none",
      cacheRejectionReason: null,
      errorMessage: null,
      progress: null,
      progressStage: null,
      activeJobId: null,
      terminalOutcome: staleResult ? "superseded" : null,
      workerStatus: "idle",
      requestIdentity: null,
      returnedIdentity: null,
      returnedFingerprint: null,
    });
    return { action: staleResult ? "stale" : "idle" };
  }

  updateInputs({ valid, fingerprint, legacyFingerprint = null, payload, identity = null, collectDiagnostics = false, diagnosticToken = null, projectId = null, versionId = null }) {
    this._projectId = projectId;
    this._versionId = versionId;
    if (!valid || !fingerprint) {
      const nextFingerprint = fingerprint || null;
      const alreadyIdle =
        this.state.status === "idle" &&
        this.state.currentCalibrationFingerprint === nextFingerprint &&
        this.state.currentJobFingerprint == null &&
        this.state.resultFingerprint == null &&
        this.state.result == null &&
        this.activeRequest == null &&
        this.timer == null &&
        this.pending == null;

      // Invalid/unavailable inputs are a stable state, not an event. Re-emitting
      // the same idle snapshot wakes BassBackgroundAnalysisOwner again and can
      // form an effect → store emit → render → effect loop.
      if (alreadyIdle) return { action: "idle_unchanged" };

      this.cancelActive();
      const staleResult = this.state.result || this.state.staleResult;
      this.pending = null;
      this.emit({
        status: "idle", currentCalibrationFingerprint: nextFingerprint,
        currentJobFingerprint: null, resultFingerprint: null,
        result: null, staleResult, previousResultStale: !!staleResult,
        cacheStatus: "none", errorMessage: null, progress: null, progressStage: null,
      });
      return { action: "idle" };
    }

    if (fingerprint !== this.manualAuthorityFingerprint) {
      this.manualAuthorityFingerprint = null;
    } else if (this.state.status === "queued" || this.state.status === "calculating" || this.state.status === "ready" || this.state.status === "stale") {
      return { action: "manual_authority_preserved" };
    }

    if (this.state.currentCalibrationFingerprint === fingerprint) {
      if (this.state.status === "queued" || this.state.status === "calculating") return { action: "duplicate_ignored" };
      if (this.state.status === "ready" && this.state.resultFingerprint === fingerprint) return { action: "already_ready" };
      if (this.state.status === "error") return { action: "error_preserved" };
    }

    this.cancelActive("superseded");
    const staleResult = this.state.result || this.state.staleResult;
    this.stage("Cache lookup", { fingerprint });
    const vKey = this._versionedCacheKey(fingerprint);
    let cacheRead = this.cache.read(vKey);
    if (!cacheRead.result && legacyFingerprint && legacyFingerprint !== fingerprint) {
      const legacyVKey = this._versionedCacheKey(legacyFingerprint);
      const legacyRead = this.cache.read(legacyVKey);
      if (legacyRead.result || legacyRead.status === "rejected-stale") {
        this.cache.entries.delete(legacyVKey);
        cacheRead = { result: null, status: "rejected-stale", reason: legacyRead.reason || "legacy-unversioned-cache-key" };
      }
    }
    const cached = cacheRead.result;
    // Cache-capability check: when diagnostics are requested, only reuse a
    // cached heavy pool that actually carries diagnostic arrays. A pool
    // generated without collectDiagnostics has diagnosticsIncluded !== true
    // and must be regenerated once. The cache entry is NOT deleted — it
    // remains valid for non-diagnostic runs. This check never changes EQ
    // behaviour, ranking, targets, filters, or P14/P18/P19/P20.
    if (cached && collectDiagnostics) {
      const cachedPool = cached.pool;
      if (!cachedPool || cachedPool.diagnosticsIncluded !== true) {
        cacheRead = { result: null, status: "rejected-stale", reason: "diagnostics-not-included" };
      }
    }
    const cachedResult = cacheRead.result;
    if (cachedResult) {
      const completedAtMs = this.now();
      this.pending = null;
      this.emit({
        status: "ready", currentCalibrationFingerprint: fingerprint,
        currentJobFingerprint: fingerprint, resultFingerprint: fingerprint,
        queuedAtMs: completedAtMs, startedAtMs: completedAtMs, completedAtMs,
        elapsedMs: 0, cacheStatus: "hit", cacheRejectionReason: null, errorMessage: null,
        previousResultStale: false, progress: null, progressStage: "Cache restored",
        result: cachedResult, staleResult: null, terminalOutcome: "complete", workerStatus: "cache-restored",
        requestIdentity: identity, returnedIdentity: cachedResult.identity || identity, returnedFingerprint: fingerprint,
      });
      return { action: "cache_hit" };
    }

    this.pending = { fingerprint, payload, identity, collectDiagnostics, diagnosticToken };
    recordDiagStage(diagnosticToken, "pending-assigned", { collectDiagnostics, pendingToken: diagnosticToken });
    const queuedAtMs = this.now();
    this.emit({
      status: staleResult ? "stale" : "queued",
      currentCalibrationFingerprint: fingerprint, currentJobFingerprint: fingerprint,
      resultFingerprint: null, queuedAtMs, startedAtMs: null, completedAtMs: null,
      elapsedMs: null, cacheStatus: cacheRead.status, cacheRejectionReason: cacheRead.reason, errorMessage: null,
      previousResultStale: !!staleResult, progress: null, progressStage: null,
      result: null, staleResult, terminalOutcome: null, workerStatus: "queued", requestIdentity: identity,
      returnedIdentity: null, returnedFingerprint: null, replacementRunCount: 0,
      });
      this.stage(cacheRead.status === "rejected-stale" ? "Cache rejected" : "Cache miss", { reason: cacheRead.reason || null });
      this.timer = this.setTimer(() => this.startPending(), this.debounceMs);
    return { action: "queued" };
  }

  requestManual({ fingerprint, payload, identity = null, collectDiagnostics = false, force = false, diagnosticToken = null, projectId = null, versionId = null }) {
    this._projectId = projectId;
    this._versionId = versionId;
    recordDiagStage(diagnosticToken, "requestManual", { collectDiagnostics, force });
    if (!fingerprint) return { action: "idle" };
    if (!force && (this.state.status === "queued" || this.state.status === "calculating") && this.state.currentJobFingerprint === fingerprint) {
      return { action: "duplicate_ignored" };
    }
    if (!force) return this.updateInputs({ valid: true, fingerprint, payload, identity, collectDiagnostics });
    const manualRequest = {
      fingerprint,
      payload,
      identity,
      collectDiagnostics: collectDiagnostics === true,
      origin: "manual-forced",
      diagnosticToken: diagnosticToken || null,
    };
    this.clearQueuedTimer();
    this.pending = null;
    this.cancelActive();
    this.manualAuthorityFingerprint = fingerprint;
    // Bypass the LRU cache for a forced manual recalculation so the worker
    // MUST produce a genuinely fresh result with the current live EQ code.
    // Normal cache reuse for automatic renders is unaffected — the cache
    // is repopulated when the worker completes.
    this.cache.entries.delete(this._versionedCacheKey(fingerprint));
    const staleResult = this.state.result || this.state.staleResult;
    this.emit({
      status: staleResult ? "stale" : "queued", currentCalibrationFingerprint: fingerprint,
      currentJobFingerprint: fingerprint, resultFingerprint: null, queuedAtMs: this.now(),
      startedAtMs: null, completedAtMs: null, elapsedMs: null, cacheStatus: "miss",
      errorMessage: null, previousResultStale: !!staleResult, progress: null,
      progressStage: null, result: null, staleResult, terminalOutcome: null, workerStatus: "queued",
      requestIdentity: identity, returnedIdentity: null, returnedFingerprint: null,
    });
    this.startRequest(manualRequest);
    return { action: "refresh_started" };
  }

  startPending() {
    this.clearQueuedTimer();
    const pendingRequest = this.pending;
    this.pending = null;
    if (!pendingRequest) return;
    this.startRequest({
      ...pendingRequest,
      collectDiagnostics: false,
      origin: "automatic-update",
    });
  }

  startRequest(request) {
    if (!request || !this.workerFactory) return;
    const requestId = `bass-${++this.requestSequence}`;
    const startedAtMs = this.now();
    this.activeRequest = {
      requestId,
      fingerprint: request.fingerprint,
      identity: request.identity,
      startedAtMs,
      collectDiagnostics: request.collectDiagnostics === true,
      origin: request.origin,
      diagnosticToken: request.diagnosticToken || null,
    };
    recordDiagStage(request.diagnosticToken, "startRequest", { workerRequestId: requestId, collectDiagnostics: this.activeRequest.collectDiagnostics, origin: this.activeRequest.origin });
    try {
      const worker = this.workerFactory();
      this.worker = worker;
      this.emit({ status: "calculating", activeJobId: requestId, startedAtMs, elapsedMs: 0, terminalOutcome: null, workerStatus: "active", requestIdentity: request.identity });
      this.stage("Worker created", { jobId: requestId });
      worker.onmessage = (event) => this.handleWorkerMessage(event?.data || {});
      worker.onerror = (event) => this.handleWorkerError(event?.message || "Worker error", requestId, request.fingerprint);
      worker.onmessageerror = () => this.handleWorkerError("Worker message could not be decoded", requestId, request.fingerprint);
      const workerRequest = {
        requestId,
        fingerprint: request.fingerprint,
        identity: request.identity,
        ...BASS_OPTIMISER_VERSIONS,
        payload: request.payload,
        collectDiagnostics: request.collectDiagnostics === true,
        origin: request.origin,
        diagnosticToken: request.diagnosticToken || null,
        dispatchedAtMs: this.now(),
      };
      recordDiagStage(request.diagnosticToken, "worker-posted", { workerRequestId: workerRequest.requestId, collectDiagnostics: workerRequest.collectDiagnostics, origin: workerRequest.origin });
/*SPTR*/globalThis.__spTim?.("product-start",requestId);/*ENDSPTR*/      worker.postMessage(workerRequest);
      this.stage("Worker request posted", { jobId: requestId });
      this.armHeartbeatTimer(requestId);
      this.terminalTimer = this.setTimer(() => this.handleWorkerError(`Bass analysis watchdog expired at: ${this.state.progressStage || "unknown stage"}`, requestId, request.fingerprint), BASS_TERMINAL_WATCHDOG_MS);
    } catch (error) {
      this.handleWorkerError(error?.message || String(error), requestId, request.fingerprint);
    }
  }

  handleWorkerMessage(message) {
    const active = this.activeRequest;
    if (!active || message.requestId !== active.requestId) return false;
    if (message.collectDiagnostics !== active.collectDiagnostics) return false;
    recordDiagStage(active.diagnosticToken, "worker-received", { workerRequestId: message.requestId, returnedToken: message.diagnosticToken || null, collectDiagnostics: message.collectDiagnostics });
    // Worker token validation: if diagnostics were requested and the returned
    // token does not match the active request token, reject the result. Do not
    // silently replace a missing or mismatched returned token with the active
    // token. Record the exact rejection reason. Normal non-diagnostic
    // calculations are unaffected (no token is created when disabled).
    if (active.collectDiagnostics && message.diagnosticToken !== active.diagnosticToken) {
      const reason = `Diagnostic token mismatch: expected ${active.diagnosticToken}, received ${message.diagnosticToken || "null"}`;
      recordDiagStage(active.diagnosticToken, "worker-result-rejected", { workerRequestId: message.requestId, reason, returnedToken: message.diagnosticToken || null });
      return this.handleCompatibilityMismatch(active, message, reason, "diagnostic-token-mismatch");
    }
    if (message.fingerprint !== active.fingerprint) return this.handleIdentityMismatch(active, message, "fingerprint");
    const envelopeCompatibility = validateOptimiserVersions(message, BASS_OPTIMISER_VERSIONS);
    if (!envelopeCompatibility.valid) return this.handleCompatibilityMismatch(active, message, envelopeCompatibility.message);
    const mismatch = identityMismatch(active.identity, message.identity);
    if (mismatch) return this.handleIdentityMismatch(active, message, mismatch);
    if (message.type === "progress") {
      const progress = message.progress && typeof message.progress === "object" ? message.progress : null;
      this.stage(typeof progress?.phase === "string" ? progress.phase : "Worker heartbeat", { jobId: active.requestId },
        { progress, elapsedMs: this.now() - active.startedAtMs, returnedIdentity: message.identity, returnedFingerprint: message.fingerprint });
      this.armHeartbeatTimer(active.requestId);
      return true;
    }
    if (message.type === "error") return this.handleWorkerError(message.error || "Unknown worker calculation error", message.requestId, message.fingerprint);
    if (message.type !== "complete") return false;/*SPTR*/globalThis.__spTim?.("product-end",message.requestId);/*ENDSPTR*/
    if (active.fingerprint !== this.state.currentCalibrationFingerprint) return this.handleIdentityMismatch(active, message, "currentCalibrationFingerprint");
    const pool = message[BASS_OPTIMISER_POOL_PROPERTY];
    // Terminal failure: the optimiser returned an explicit non-complete generation
    // status (e.g. invalid-inputs, invalid-anchor). This is NOT a compatibility
    // mismatch — do not retry. Clear the Updating state immediately and surface
    // the warning message so the UI shows the failure reason.
    if (pool && pool.generationStatus && pool.generationStatus !== "complete") {
      const warningMessage = pool.warningMessage || `Bass analysis failed: ${pool.generationStatus}`;
      return this.handleTerminalFailure(active, warningMessage, pool.generationStatus);
    }
    // Terminal outcome: complete generation with zero candidates. This is a
    // legitimate physical rejection, not a compatibility mismatch. Without
    // this intercept, validateCachedBassResult would classify it as
    // "candidate-pool-empty" and trigger a compatibility retry.
    if (pool && Array.isArray(pool.candidates) && pool.candidates.length === 0) {
      const missingInputs = Array.isArray(pool.missingInputs) ? pool.missingInputs : [];
      const warningMessage = missingInputs.length
        ? `Bass analysis rejected: missing mandatory input${missingInputs.length > 1 ? "s" : ""} ${missingInputs.join(", ")}`
        : (pool.warningMessage || "No physically valid EQ candidate generated");
      return this.handleTerminalFailure(active, warningMessage, "no-candidates");
    }
    const completedAtMs = this.now();
    const returnedIdentity = message.identity || active.identity;
    const result = {
      pool: message[BASS_OPTIMISER_POOL_PROPERTY], identity: returnedIdentity,
      calibrationFingerprint: returnedIdentity?.calibrationFingerprint,
      fingerprint: message.fingerprint,
      protocolVersion: message.protocolVersion,
      poolVersion: message.poolVersion,
      engineVersion: message.engineVersion,
      resultSchemaVersion: message.resultSchemaVersion,
      metricSchemaVersion: message.metricSchemaVersion,
      calculationTimeMs: completedAtMs - active.startedAtMs, completedAtMs,
      startedAtMs: active.startedAtMs,
      collectDiagnostics: active.collectDiagnostics === true,
      diagnosticToken: active.diagnosticToken || message.diagnosticToken || null,
      workerRequestId: active.requestId,
    };
    recordDiagStage(active.diagnosticToken, "worker-completed", { workerRequestId: active.requestId, collectDiagnostics: active.collectDiagnostics });
    const validation = validateCachedBassResult(result, { fingerprint: active.fingerprint });
    if (!validation.valid) return this.handleCompatibilityMismatch(active, message, `Rejected incompatible optimiser result: ${validation.message || validation.reason}`);
    // Terminal outcome: complete generation with candidates but zero
    // selectable (physically credible) candidates. All generated EQ banks
    // violated product capability or bank limits. Treat as terminal — do not
    // retry automatically. Manual retry remains available via requestManual.
    const poolSelectable = Array.isArray(pool.selectablePool) ? pool.selectablePool : [];
    const poolPhysicallyCredible = Number.isFinite(pool.physicallyCredibleCount) ? pool.physicallyCredibleCount : poolSelectable.length;
    if (poolSelectable.length === 0 || poolPhysicallyCredible === 0) {
      const warningMessage = pool.warningMessage || "No physically valid EQ candidate — all generated banks exceeded product capability or bank limits";
      return this.handleTerminalFailure(active, warningMessage, "no-selectable-candidates");
    }
    // All validation passed (identity, versions, fingerprint, pool, selectable
    // candidates). Record worker-result-validated only now — not before.
    recordDiagStage(active.diagnosticToken, "worker-result-validated", { workerRequestId: active.requestId, validationValid: true });
    // These stages run in one message callback. Keep every diagnostic, but
    // notify subscribers once with the coherent result, after the cache write.
    const event = stage => ({ stage, atMs: this.now(), jobId: active.requestId });
/*SPTR*/globalThis.__spTim?.("validated");/*ENDSPTR*/    const terminalStages = [event("Main thread received result"), event("Fingerprint validated")];
    this.cache.set(this._versionedCacheKey(active.fingerprint), result);
    terminalStages.push(event("Cache written"));
    this.terminateWorker();
    this.pending = null;
    this.emit({
      status: "ready", result, staleResult: null, terminalOutcome: "complete", workerStatus: "complete",
      resultFingerprint: active.fingerprint, currentJobFingerprint: active.fingerprint,
      returnedIdentity, returnedFingerprint: message.fingerprint,
      completedAtMs, elapsedMs: result.calculationTimeMs, cacheStatus: "fresh", cacheRejectionReason: this.state.cacheRejectionReason,
      errorMessage: null, previousResultStale: false, progressStage: "Job marked complete",
      lastHeartbeatAtMs: this.now(), lastHeartbeatAgeMs: 0, stalled: false,
      lifecycleTrace: [...this.state.lifecycleTrace, ...terminalStages, event("Job marked complete")],
    });
/*SPTR*/globalThis.__spTim?.("notifyEnd");/*ENDSPTR*/    recordDiagStage(active.diagnosticToken, "background-result-published", { workerRequestId: active.requestId, resultFingerprint: active.fingerprint });
    return true;
  }

  handleIdentityMismatch(active, message, field) {
    const expected = { ...BASS_OPTIMISER_VERSIONS, fingerprint: active.fingerprint };
    const actual = { ...message, fingerprint: message.fingerprint };
    const reason = `Returned result identity mismatch: ${field}; ${describeOptimiserCompatibility(expected, actual, "identity-mismatch")}`;
    return this.handleCompatibilityMismatch(active, message, reason, field);
  }
  handleCompatibilityMismatch(active, message, reason, field = "worker-handshake") {
    const replacementRunCount = this.state.replacementRunCount || 0;
    this.stage("Job superseded", { jobId: active.requestId, field, terminalOutcome: "superseded" });
    this.cache.entries.delete(this._versionedCacheKey(active.fingerprint));
    this.terminateWorker();
    if (replacementRunCount < 1 && this.pending) {
      this.emit({ status: "calculating", terminalOutcome: "superseded", errorMessage: reason, replacementRunCount: 1, workerStatus: "replacing", result: null, resultFingerprint: null });
      this.startPending();
    } else {
      this.pending = null;
      this.emit({ status: "error", terminalOutcome: "error", workerStatus: "error", errorMessage: reason, completedAtMs: this.now(), result: null, resultFingerprint: null });
    }
    return true;
  }

  reportMainThreadError(error, stage = "Result adaptation") {
    const message = error?.message || String(error);
    this.stage(`${stage} error`, { terminalOutcome: "error" });
    this.terminateWorker();
    this.pending = null;
    this.emit({ status: "error", terminalOutcome: "error", workerStatus: "error", errorMessage: `${message} (last stage: ${stage})`, completedAtMs: this.now(), result: null, resultFingerprint: null });
  }

  handleWorkerError(error, requestId, fingerprint) {
    const active = this.activeRequest;
    if (!active || requestId !== active.requestId || fingerprint !== active.fingerprint) return false;
    const elapsedMs = this.now() - active.startedAtMs;
    const lastStage = this.state.progressStage || "unknown stage";
    this.stage("Job error", { jobId: requestId, terminalOutcome: "error" });
    this.terminateWorker();
    this.pending = null;
    this.emit({ status: "error", terminalOutcome: "error", workerStatus: "error", errorMessage: `${error} (last stage: ${lastStage})`, elapsedMs, completedAtMs: this.now(), result: null, resultFingerprint: null });
    return true;
  }

  handleTerminalFailure(active, errorMessage, generationStatus) {
    const elapsedMs = this.now() - active.startedAtMs;
    this.stage("Job terminal failure", { jobId: active.requestId, terminalOutcome: generationStatus || "error" });
    this.terminateWorker();
    this.pending = null;
    this.emit({
      status: "error", terminalOutcome: generationStatus || "error", workerStatus: "error",
      errorMessage, elapsedMs, completedAtMs: this.now(), result: null, resultFingerprint: null,
    });
    return true;
  }

  dispose() {
    const hadActiveJob = !!this.activeRequest;
    this.cancelActive("cancelled");
    this.pending = null;
    if (hadActiveJob) this.emit({ status: "idle", terminalOutcome: "cancelled", workerStatus: "cancelled", completedAtMs: this.now() });
  }
}

export const createOptimiserWorker = () => new Worker(new URL("../../utils/bassOptimiser.worker.js", import.meta.url), {
  type: "module",
  name: bassOptimiserVersionSignature(),
});
export function createBassBackgroundAnalysisStore() {
  return new BassBackgroundAnalysisController({ workerFactory: createOptimiserWorker });
}
export const bassBackgroundAnalysisStore = createBassBackgroundAnalysisStore();