import { getEditingControlState } from "@/components/state/editingControlStore";
import { getSaveMode } from "@/components/state/sharedProjectSave";
// recommendationPersistence.js
// ---------------------------------------------------------------------------
// Persists the Recommendation Engine output alongside the canonical bass
// result in ProjectAnalysisCache.
//
// The recommendation is stored within the completed_by_fingerprint snapshot
// for the current result fingerprint. This way it is:
//   1. Automatically invalidated when the design changes (new fingerprint)
//   2. Available to all consumers that read the canonical bass result
//   3. A single source of truth for engineering reasoning
//
// This module is purely additive — it does NOT modify the existing bass
// persistence logic. It reads the current ProjectAnalysisCache record and
// attaches the recommendation to the existing snapshot.
// ---------------------------------------------------------------------------

import { base44 } from '@/api/base44Client';
import { engineeringEntity } from '@/components/state/engineeringEntityAccess';
import { hasRateLimit } from '@/lib/rateLimitCoordination.js';
import { flushBassAuthorityWrite, joinPendingRecommendation } from '@/components/room/bass/bassAuthorityWriteQueue';
import { withBassCacheWriteLock } from '@/components/room/bass/bassCacheWriteLock';
import { canonicalSavedValue } from '@/components/room/bass/durableBassWrite';
import { readProjectAnalysisCacheRecord, invalidateProjectAnalysisCacheRead } from '@/components/state/projectReadCache';

// In-memory cache for the current recommendation (per project+version)
const memoryByProject = new Map();
const listeners = new Set();
const persistenceWrites = new Map();
// How many attempts the last WRITE for a project+version needed. Read by the
// optimiser run diagnostic instrumentation — never a claim about the record.
const attemptsByProject = new Map();
const diagnosticsByProject = new Map();
export function getPublicationDiagnostics(projectId, versionId) {
  return diagnosticsByProject.get(`${projectId}::${versionId}`) || null;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * WHY a publication could not be written. The caller states the failure from
 * this record instead of guessing at a cause.
 */
export const PUBLICATION_FAILURE_CATEGORY = Object.freeze({
  /** The snapshot was there and the write itself was refused. */
  WRITE_REFUSED: "write_refused",
  /** The bass snapshot the recommendation belongs to never appeared. */
  SNAPSHOT_MISSING: "snapshot_missing",
});

// Each iteration is a fresh entity read. On the shared route it also
// resolves both participants and the grant. Drain the exact write instead.
const SNAPSHOT_WAIT_ITERATIONS = 20;
const SNAPSHOT_WAIT_MS = 250;

// How many times ONE write is attempted before it is reported as failed.
//
// This is deliberately small. A write refused by the app's write-traffic limit
// is only made worse by repeating it: every further attempt adds the traffic
// that caused the refusal. A confirmed rate limit stops after reconciliation.
// Other transient failures retain their original bounded retry.
const DEFAULT_WRITE_ATTEMPTS = 2;
const WRITE_RETRY_BACKOFF_MS = 750;

// The last publication failure for a project+version, so the caller that needs
// it (the optimiser run) can state the real cause. Never a claim about the
// record: it describes the attempt alone.
const failureByProject = new Map();

function recordFailure(key, { category, error = null, attempts = 0 } = {}) {
  const detail = error == null
    ? null
    : (typeof error === "string" ? error : (error?.message || String(error)));
  failureByProject.set(key, {
    category: category || PUBLICATION_FAILURE_CATEGORY.WRITE_REFUSED,
    message: detail
      ? `The optional recommendation could not be saved: ${detail}`
      : "The optional recommendation could not be saved.",
    error: detail,
    limited: !!error && hasRateLimit(error),
    attempts: Number.isFinite(Number(attempts)) ? Math.floor(Number(attempts)) : 0,
    at: new Date().toISOString(),
  });
}

/**
 * The most recent publication failure for this project+version, or null when
 * the last publication succeeded. Diagnostic and reporting only.
 */
export function getPublicationFailure(projectId, versionId) {
  return failureByProject.get(`${projectId}::${versionId}`) || null;
}

/**
 * How many attempts the most recent publication for this project+version took.
 * 0 when nothing has been published yet. Diagnostic only.
 */
export function getPublicationAttempts(projectId, versionId) {
  return attemptsByProject.get(`${projectId}::${versionId}`) || 0;
}

function notify() {
  listeners.forEach((l) => l());
}

/**
 * Publish a recommendation to the in-memory store and persist it to the
 * ProjectAnalysisCache alongside the canonical bass result.
 *
 * @param {string} projectId
 * @param {string} versionId
 * @param {object} recommendation - the recommendation object
 * @param {string} resultFingerprint - the bass result fingerprint
 */
export async function publishRecommendation(
  projectId,
  versionId,
  recommendation,
  resultFingerprint,
  { writeAttempts = DEFAULT_WRITE_ATTEMPTS } = {},
) {
  const key = `${projectId}::${versionId}`;

  // Preserve the previous authoritative recommendation until the write succeeds.
  const started = performance.now();
  const diagnostics = { queueMs: 0, readMs: 0, writeMs: 0, backoffMs: 0, reads: 0, writes: 0, totalMs: 0 };

  // The final bass contract may be authoritative in memory before its cache
  // snapshot has finished writing. Wait for that exact fingerprint instead of
  // silently dropping the recommendation during the auto-apply handoff.
  if (!projectId || projectId === 'free' || !resultFingerprint || !recommendation) return false;

  const mode = getSaveMode(projectId);
  if (mode === 'blocked') return false;
  const shared = mode === 'server';
  const origin = shared && getEditingControlState();
  const stillEditing = () => {
    if (!shared) return getSaveMode(projectId) === 'direct';
    const now = getEditingControlState();
    return getSaveMode(projectId) === 'server' && now.session === origin.session &&
      now.fence === origin.fence && now.expiresAt > Date.now();
  };
  const previousWrite = persistenceWrites.get(key) || Promise.resolve();
  const write = previousWrite.catch(() => {}).then(async () => {
    diagnostics.queueMs = performance.now() - started;
    attemptsByProject.set(key, 0);
    if (!stillEditing()) return false;
    const boundedWrites = shared ? 1 : Number.isFinite(Number(writeAttempts)) && Number(writeAttempts) > 0
      ? Math.floor(Number(writeAttempts))
      : DEFAULT_WRITE_ATTEMPTS;

    // A large diagnostic plan must not turn the final foreground save
    // into an oversized request. Wait for that save, then patch only the
    // recommendation under a fresh revision and verify by readback.
    const independent = getSaveMode(projectId)==='direct' &&
      /^cal:v[0-9]+:[a-f0-9]+(?:[|][a-z0-9:_-]+)*$/i.test(resultFingerprint) && JSON.stringify(recommendation).length > 65536;
    if (independent && !await flushBassAuthorityWrite(projectId,versionId)) {
      recordFailure(key, { category: PUBLICATION_FAILURE_CATEGORY.SNAPSHOT_MISSING,
        error: new Error('The bass save was not verified. Recommendation not attempted.'), attempts:0 });
      return false;
    }
    const joined = independent ? null : joinPendingRecommendation(key, resultFingerprint, recommendation);
    if (joined) {
      const start = performance.now();
      const saved = await joined;
      diagnostics.writeMs += performance.now() - start;
      diagnostics.joinedAuthority = true;
      if (saved) {
        failureByProject.delete(key);
        memoryByProject.set(key, { recommendation, resultFingerprint, publishedAt: new Date().toISOString() });
        notify();
        return true;
      }
      // Do not retry an ambiguous foreground write here. The foreground
      // owner reconciles it. The saved plan remains available for recovery.
      recordFailure(key, { category: PUBLICATION_FAILURE_CATEGORY.WRITE_REFUSED,
        error: new Error("The combined bass and recommendation save was not confirmed."), attempts: 1 });
      return false;
    }
    // ── 1. WAIT for the result's own snapshot. No write is attempted here. ──
    if (shared && !await flushBassAuthorityWrite(projectId, versionId)) {
      recordFailure(key, { category: PUBLICATION_FAILURE_CATEGORY.SNAPSHOT_MISSING,
        error: new Error('The shared bass write was not verified.'), attempts:0 });
      return false;
    }
    const checks = shared ? 1 : SNAPSHOT_WAIT_ITERATIONS;
    for (let wait = 0; wait < checks; wait += 1) {
      if (!stillEditing()) return false;
      let record = null;
      let snapshot = null;
      let readError = null;
      const readStarted = performance.now();
      diagnostics.reads++;
      try {
        record = await readProjectAnalysisCacheRecord(projectId, versionId, { force: true, authorityOnly: true });
        snapshot = (record?.completed_by_fingerprint || {})[resultFingerprint] || null;
      } catch (e) {
        readError = e;
        if (hasRateLimit(e)) {
          recordFailure(key, { category: PUBLICATION_FAILURE_CATEGORY.SNAPSHOT_MISSING, error: e, attempts: 0 });
          return false;
        }
      } finally {
        diagnostics.readMs += performance.now() - readStarted;
      }

      if (record && snapshot) {
        // ── 2. THE WRITE, bounded. A refusal is reported, never stormed. ──
        for (let attempt = 0; attempt < boundedWrites; attempt += 1) {
          attemptsByProject.set(key, attempt + 1);
          const writeStarted = performance.now();
          let limited = false;
          try {
            await withBassCacheWriteLock(key, async () => {
              if (!stillEditing()) throw new Error('Editing has stopped.');
              diagnostics.reads++;
              const fresh = await readProjectAnalysisCacheRecord(projectId, versionId, { force: true, authorityOnly: true });
              if (!stillEditing()) throw new Error('Editing has stopped.');
              const current = fresh?.completed_by_fingerprint?.[resultFingerprint];
              if (!fresh?.id || !current) throw new Error('The completed bass snapshot disappeared before recommendation save.');
              const expected = { ...fresh.completed_by_fingerprint, [resultFingerprint]: { ...current, recommendation } };
              if (canonicalSavedValue(fresh.completed_by_fingerprint) === canonicalSavedValue(expected)) return;
              let writeError = null;
              let acknowledged = null;
              try {
                diagnostics.writes++;
                const entity = engineeringEntity('ProjectAnalysisCache', projectId, versionId);
                if (getSaveMode(projectId)==='direct' && fresh.updated_date &&
                    /^cal:v[0-9]+:[a-f0-9]+(?:[|][a-z0-9:_-]+)*$/i.test(resultFingerprint) && typeof entity.updateMany==='function') {
                  // The count alone cannot prove success. Fall through to exact readback.
                  await entity.updateMany({id:fresh.id, project_id:projectId, version_id:versionId,
                    updated_date:fresh.updated_date}, {$set:{
                    ['completed_by_fingerprint.'+resultFingerprint+'.recommendation']:recommendation
                  }});
                } else {
                  acknowledged = await entity.update(fresh.id, { completed_by_fingerprint: expected });
                }
              } catch (e) { writeError = e; limited = hasRateLimit(e); }
              // STEP-4: the write returned the stored record carrying exactly the intended
              // content, so the outcome is established; no second read. A failed, lost or
              // different response is verified by the readback below.
              if (!writeError && acknowledged?.id === fresh.id
                && canonicalSavedValue(acknowledged.completed_by_fingerprint) === canonicalSavedValue(expected)) return;
              diagnostics.reads++;
              const verified = await readProjectAnalysisCacheRecord(projectId, versionId, { force: true, authorityOnly: true });
              if (verified?.id !== fresh.id || verified.project_id !== projectId || verified.version_id !== versionId
                || canonicalSavedValue(verified.completed_by_fingerprint) !== canonicalSavedValue(expected)) {
                throw writeError || new Error('Recommendation save could not be verified by durable readback.');
              }
            }, { background: true });
            invalidateProjectAnalysisCacheRead(projectId, versionId);
            failureByProject.delete(key);
            memoryByProject.set(key, { recommendation, resultFingerprint, publishedAt: new Date().toISOString() });
            notify();
            return true;
          } catch (e) {
            recordFailure(key, {
              category: PUBLICATION_FAILURE_CATEGORY.WRITE_REFUSED,
              error: e,
              attempts: attempt + 1,
            });
            if (limited || hasRateLimit(e)) break;
          } finally {
            diagnostics.writeMs += performance.now() - writeStarted;
          }
          if (attempt < boundedWrites - 1) {
            const backoffStarted = performance.now();
            await sleep(WRITE_RETRY_BACKOFF_MS);
            diagnostics.backoffMs += performance.now() - backoffStarted;
          }
        }
        // Every attempt was refused. The caller states the failure and the run
        // ends; the same refused write is never repeated further.
        console.warn('[RecommendationPersistence] Publication refused:', getPublicationFailure(projectId, versionId)?.message);
        return false;
      }

      recordFailure(key, {
        category: PUBLICATION_FAILURE_CATEGORY.SNAPSHOT_MISSING,
        error: readError || "The exact completed bass snapshot for this result fingerprint is missing.",
        attempts: 0,
      });
      if (wait < checks - 1) {
        const backoffStarted = performance.now();
        await sleep(SNAPSHOT_WAIT_MS);
        diagnostics.backoffMs += performance.now() - backoffStarted;
      }
    }
    // The snapshot the recommendation belongs to never appeared.
    return false;
  });
  persistenceWrites.set(key, write);
  try {
    return await write;
  } finally {
    diagnostics.totalMs = performance.now() - started;
    diagnosticsByProject.set(key, diagnostics);
    if (persistenceWrites.get(key) === write) persistenceWrites.delete(key);
  }
}

/**
 * Read the current recommendation from the in-memory store.
 *
 * @param {string} projectId
 * @param {string} versionId
 * @returns {{ recommendation: object|null, resultFingerprint: string|null, publishedAt: string|null }}
 */
export function getRecommendation(projectId, versionId) {
  const key = `${projectId}::${versionId}`;
  return memoryByProject.get(key) || { recommendation: null, resultFingerprint: null, publishedAt: null };
}

/**
 * Hydrate the recommendation from the ProjectAnalysisCache on project load.
 *
 * @param {string} projectId
 * @param {string} versionId
 * @param {string} resultFingerprint - the current bass result fingerprint
 */
export async function hydrateRecommendation(projectId, versionId, resultFingerprint) {
  if (!projectId || projectId === 'free' || !resultFingerprint) return;

  const key = `${projectId}::${versionId}`;

  // Don't overwrite an existing in-memory recommendation
  if (memoryByProject.has(key)) return;

  try {
    const record = await readProjectAnalysisCacheRecord(projectId, versionId, { force: true, authorityOnly: true });

    if (!record) return;

    const completedByFingerprint = record.completed_by_fingerprint || {};
    const snapshot = completedByFingerprint[resultFingerprint];

    if (snapshot?.recommendation) {
      memoryByProject.set(key, {
        recommendation: snapshot.recommendation,
        resultFingerprint,
        publishedAt: snapshot.recommendation?.generatedAt || null,
      });
      notify();
    }
  } catch (e) {
    // Hydration failure is non-fatal
  }
}

/**
 * Clear the recommendation for a project+version (when the design changes).
 *
 * @param {string} projectId
 * @param {string} versionId
 */
export function clearRecommendation(projectId, versionId) {
  const key = `${projectId}::${versionId}`;
  if (memoryByProject.has(key)) {
    memoryByProject.delete(key);
    notify();
  }
}

/**
 * Subscribe to recommendation changes.
 *
 * @param {function} listener
 * @returns {function} unsubscribe
 */
export function subscribeRecommendation(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}