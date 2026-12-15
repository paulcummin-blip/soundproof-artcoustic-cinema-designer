import { encodeTargetBank } from "./targetBankStorage.js";
import { engineeringEntity } from "@/components/state/engineeringEntityAccess";
import { invalidateProjectAnalysisCacheRead, readProjectRecord } from "@/components/state/projectReadCache";
import { publishBassReconciliationStatus } from "./bassReconciliationStatus";
import { persistBassAuthorityDurably } from "./durableBassWrite";
import { PERSISTENCE_OUTCOME as OUTCOME, verificationError } from "./persistenceOutcome.js";
import { getOptimiseWorkflowState } from "./optimiseWorkflow/optimiseWorkflowStore";
import { pendingForegroundBank } from "./p14TargetCache";
import { withBassCacheWriteLock } from "./bassCacheWriteLock";

/**
 * Coalesced ProjectAnalysisCache writes for the completed bass authority.
 *
 * Entity write volume is metered per app, and the background analysis publishes
 * a new current authority for every target it settles. Writing each publish to
 * ProjectAnalysisCache immediately produced a burst that trips
 * "App entity write traffic volume limit exceeded". Writes are therefore
 * coalesced here:
 *   - the in-memory authority still updates immediately (the UI is never delayed);
 *   - only the LAST state of a burst is written;
 *   - a write is skipped entirely when the row already holds that authority;
 *   - writes stay serialised per project;
 *   - a pending write is never held longer than MAX_WRITE_DELAY_MS, so a
 *     continuously running burst still persists its latest state.
 */
const WRITE_COALESCE_MS = 3000;
const MAX_WRITE_DELAY_MS = 10000;
const latestWrites = new Map();
const pendingWrites = new Map();     // key -> latest unwritten authority
const writeChains = new Map();
const unsettled = new Set();
export function hasOutstandingBassWrite(key) {
  return pendingWrites.has(key) || unsettled.has(key);
}
// A flushed write is still joinable during the lock wait and initial read.
// Never hold the foreground action to wait for a recommendation.
const preparingWrites = new Map();       // key -> serialised in-flight write

/** The exact entity operation the write performs, named so a failure is actionable. */
function describeWriteOperation(record) {
  return record?.id
    ? `update ProjectAnalysisCache ${record.id}`
    : "create ProjectAnalysisCache";
}

/** The server's own response, when the SDK surfaced one. Never invented. */
function describeWriteResponse(error) {
  const response = error?.response;
  if (response == null) return null;
  if (typeof response === "string") return response.slice(0, 1000);
  try {
    return JSON.stringify({ status: response.status ?? null, data: response.data ?? null }).slice(0, 1000);
  } catch {
    return String(response);
  }
}

/** The serialised size of the write, so a size-related refusal is visible. */
function payloadBytes(payload) {
  try {
    return JSON.stringify(payload)?.length ?? null;
  } catch {
    return null;
  }
}

/**
 * One line naming what actually failed: the operation, the error, the server's
 * response and the payload size. Reported instead of speculating about a cause.
 */
function describeWriteFailure(error, operation, payload) {
  const parts = [`${operation} failed: ${error?.message || String(error)}`];
  const status = error?.response?.status ?? error?.status;
  if (Number.isFinite(Number(status))) parts.push(`HTTP ${status}`);
  const response = describeWriteResponse(error);
  if (response) parts.push(`response: ${response}`);
  const bytes = payloadBytes(payload);
  if (Number.isFinite(bytes)) parts.push(`payload ${bytes} bytes`);
  return parts.join(" | ");
}

export function queueBassAuthorityWrite(key, signature, record, payload) {
  if (!key || key === "free::free" || !payload) return Promise.resolve(null);
  const [projectId, versionId] = String(key).split("::");
  publishBassReconciliationStatus(projectId, versionId, { writeAttempted: false, writePending: true, writePendingFingerprint: payload.current_fingerprint, writeSucceeded: null, writeError: null, persistenceOutcome: null, writeFailedFingerprint: null });
  let pending = pendingWrites.get(key);
  if (!pending) {
    pending = { record: null, payload: null, signature: null, resolvers: [], timer: null, firstQueuedAt: 0 };
    pendingWrites.set(key, pending);
  }
  pending.record = record;
  pending.payload = payload;
  pending.signature = signature;
  pending.generation = (latestWrites.get(key) || 0) + 1;
  latestWrites.set(key, pending.generation);
  const settled = new Promise((resolve) => pending.resolvers.push(resolve));
  const now = Date.now();
  if (!pending.firstQueuedAt) pending.firstQueuedAt = now;
  if (pending.timer) clearTimeout(pending.timer);
  const waited = now - pending.firstQueuedAt;
  if (waited >= MAX_WRITE_DELAY_MS) {
    flushQueuedBassAuthorityWrite(key);
  } else {
    pending.timer = setTimeout(
      () => { flushQueuedBassAuthorityWrite(key); },
      // Let large provisional results coalesce within the existing bound.
      // Authoritative publication, manual verification and page hide still
      // drain immediately, independent of the timer.
      // Give the exact run a chance to attach its final recommendation. Plan
      // completion, publication and page close all flush immediately.
      (getOptimiseWorkflowState(projectId, versionId).status === "recalculating" ||
        (payload.status==="complete" && signature?.length>500000))
        ? MAX_WRITE_DELAY_MS - waited : Math.min(WRITE_COALESCE_MS, MAX_WRITE_DELAY_MS - waited),
    );
  }
  return settled;
}

// The recommendation writer calls this only after saving the plan. Take
// ownership synchronously: later generations cannot inherit this attachment.
// No pending match => use the normal locked snapshot and readback path.
export function joinPendingRecommendation(key, fingerprint, recommendation) {
  const queued = pendingWrites.get(key);
  const pending = queued || preparingWrites.get(key);
  if (!pending || pending.recommendation || latestWrites.get(key) !== pending.generation) return null;
  const payload = pending.payload;
  const current = payload?.completed_by_fingerprint?.[fingerprint];
  if (!recommendation || !fingerprint || payload?.status !== "complete"
      || payload.current_fingerprint !== fingerprint || current?.job?.resultFingerprint !== fingerprint) return null;
  pending.recommendation = recommendation;
  if (queued) return flushQueuedBassAuthorityWrite(key);
  return new Promise(resolve => pending.resolvers.push(resolve));
}

async function flushQueuedBassAuthorityWrite(key) {
  const pending = pendingWrites.get(key);
  if (!pending || !pending.payload) return writeChains.get(key) || true;
  pendingWrites.delete(key);
  if (pending.timer) clearTimeout(pending.timer);
  const { record, payload, signature, resolvers, generation } = pending;
  preparingWrites.set(key, pending);
  const seal = () => {
    if (preparingWrites.get(key) === pending) preparingWrites.delete(key);
    return pending.recommendation;
  };
  const chain = (writeChains.get(key) || Promise.resolve()).then(async () => {
    const [projectId, versionId] = String(key).split("::");
    try {
      let project;
      try { project = await readProjectRecord(projectId); }
      catch (error) { throw verificationError("The owning project could not be verified.", error); }
      if (!project) throw verificationError("The owning project could not be verified.");
      const seed = pendingForegroundBank(projectId, versionId, payload);
      const encoded = seed && await encodeTargetBank(seed.snapshot);
      const receipt = await withBassCacheWriteLock(key, async () => {
        // A newer pending selection owns the next write. Never claim a
        // receipt for the skipped generation or discard an attached plan.
        if (latestWrites.get(key)!==generation && !pending.recommendation) return null;
        const recent = seed && pendingForegroundBank(projectId, versionId, payload);
        const bank = recent && JSON.stringify(recent.snapshot) === JSON.stringify(seed.snapshot) ? recent : null;
        const verified = await persistBassAuthorityDurably(engineeringEntity("ProjectAnalysisCache", projectId, versionId),
          bank ? { ...payload, target_cache: encoded } : payload, { accountId: project.account_id, takeRecommendation: seal });
        bank?.acknowledge();
        return verified;
      });
      if (!receipt) return false;
      invalidateProjectAnalysisCacheRead(projectId, versionId);
      if (latestWrites.get(key) === generation) publishBassReconciliationStatus(projectId, versionId, {
        writePending: false, writeAttempted: receipt.disposition !== "verified-existing",
        writeSucceeded: true, writeError: null, writeFailedFingerprint: null, persistenceOutcome: null,
        writeDisposition: receipt.disposition, verifiedRecordId: receipt.row.id,
        verifiedFingerprint: receipt.fingerprint, verifiedAt: new Date().toISOString(),
      });
      return true;
    } catch (e) {
      seal();
      const kind = e?.persistenceOutcome || OUTCOME.FAILED;
      const attempted = kind === OUTCOME.FAILED || kind === OUTCOME.OUTCOME_UNVERIFIED;
      const operation = kind === OUTCOME.VERIFICATION_UNAVAILABLE ? "Verify saved bass evidence"
        : kind === OUTCOME.ADMISSION_DENIED ? "Verify editing authority"
        : describeWriteOperation(record);
      if (latestWrites.get(key) === generation) publishBassReconciliationStatus(projectId, versionId, {
        writePending: false, writeAttempted: attempted,
        writeSucceeded: kind === OUTCOME.FAILED ? false : null,
        persistenceOutcome: kind,
        ...(kind === OUTCOME.VERIFICATION_UNAVAILABLE ? { readStatus: "unavailable", readError: e.message } : {}),
        writeOperation: operation,
        writeError: describeWriteFailure(e, operation, payload),
        writeResponse: describeWriteResponse(e),
        writePayloadBytes: attempted ? payloadBytes(payload) : null,
        writeFailedFingerprint: payload?.current_fingerprint || null,
      });
      return false;
    }
  });
  const tail = chain.catch(() => false);
  writeChains.set(key, tail);
  unsettled.add(key);
  const written = await tail;
  if (writeChains.get(key) === tail) unsettled.delete(key);
  seal();
  for (const resolve of resolvers.splice(0)) resolve(written);
  return written;
}

/** Settle this version's existing queued bass write before engineering publication. */
export function flushBassAuthorityWrite(projectId, versionId) {
  return flushQueuedBassAuthorityWrite(`${projectId}::${versionId}`);
}

/** Write anything still queued — used on page close and on test teardown. */
export function flushQueuedBassAuthorityWrites() {
  for (const key of Array.from(pendingWrites.keys())) flushQueuedBassAuthorityWrite(key);
}

/** Test-only: forget all queue state. */
export function resetBassAuthorityWriteQueue() {
  for (const pending of pendingWrites.values()) if (pending.timer) clearTimeout(pending.timer);
  pendingWrites.clear();
  preparingWrites.clear();
  latestWrites.clear();
  writeChains.clear();
  unsettled.clear();
}

// A pending write must not be lost when the page closes mid-burst.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("pagehide", () => { flushQueuedBassAuthorityWrites(); });
}