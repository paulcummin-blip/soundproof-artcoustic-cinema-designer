/**
 * correspondenceRecovery.js — BRIEF-02A (dealer interface, pure)
 * ---------------------------------------------------------------
 * What happens when a project has been created but its original correspondence is
 * not confirmed as stored.
 *
 * - The project already exists and its credit is already spent. Nothing here can
 *   create another project, charge another credit or regenerate the brief: the only
 *   backend action used is `save_correspondence` against the existing project id.
 * - The submitted text is kept (session storage) until the outcome is KNOWN, so the
 *   dealer never has to paste it again.
 * - "Saved" is accepted only when the backend returns the fingerprint of the exact
 *   text that was submitted. A record belonging to different correspondence is a
 *   mismatch, never a confirmation.
 * - Recovery is bounded: a few attempts, each with a time limit. A lost response is
 *   an ambiguous outcome, so it is retried; the backend is idempotent per text.
 *
 * No React, no SDK: callers pass `invoke`, `storage` and (in tests) `sleep`.
 */

import { correspondenceFingerprint, normaliseCorrespondenceText } from '../../../../shared/correspondenceFingerprint.js';

export const RECOVERY_ATTEMPTS = 3;
export const RECOVERY_BACKOFF_MS = [400, 1200];
export const RECOVERY_TIMEOUT_MS = 15000;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const recoveryStorageKey = (userId, accountId) =>
  (userId ? `soundproof.pendingCorrespondence.${userId}.${accountId || 'internal'}` : null);

export function readRecovery(storage, key) {
  if (!storage || !key) return null;
  try {
    const raw = storage.getItem(key);
    if (raw === null || raw === undefined) return null;
    const record = JSON.parse(raw);
    return record && typeof record.project_id === 'string' && typeof record.text === 'string' && record.text.trim() ? record : null;
  } catch { return null; }
}

function writeRecovery(storage, key, record) {
  try { storage?.setItem(key, JSON.stringify(record)); } catch { /* held in memory by the caller */ }
}

export function clearRecovery(storage, key) {
  try { storage?.removeItem(key); } catch { /* nothing to clear */ }
}

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(Object.assign(new Error('TIMEOUT'), { timeout: true })), ms);
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

/**
 * Complete the correspondence of an EXISTING project.
 * @returns {Promise<{status: 'SAVED'|'MISMATCH'|'REFUSED'|'UNSAVED', attempts: number}>}
 */
export async function saveCorrespondenceForProject({
  invoke, projectId, text,
  attempts = RECOVERY_ATTEMPTS, backoffMs = RECOVERY_BACKOFF_MS, timeoutMs = RECOVERY_TIMEOUT_MS, sleep = defaultSleep,
}) {
  const clean = normaliseCorrespondenceText(text);
  const fingerprint = correspondenceFingerprint(clean);
  let used = 0;
  for (let i = 0; i < attempts; i += 1) {
    used += 1;
    try {
      const res = await withTimeout(Promise.resolve(invoke({ action: 'save_correspondence', project_id: projectId, text: clean })), timeoutMs);
      if (res?.saved === true) {
        return res.fingerprint === fingerprint ? { status: 'SAVED', attempts: used } : { status: 'MISMATCH', attempts: used };
      }
    } catch (e) {
      const status = e?.response?.status ?? e?.status;
      const code = e?.response?.data?.code ?? e?.data?.code;
      if (status === 409 && code === 'CORRESPONDENCE_MISMATCH') return { status: 'MISMATCH', attempts: used };
      // The project is no longer reachable by this user (removed, or access withdrawn):
      // retrying can never succeed, so the outstanding record is not kept alive.
      if (status === 403 || status === 404) return { status: 'REFUSED', attempts: used };
      const retryable = !status || status >= 500 || status === 429 || status === 408;
      if (!retryable) return { status: 'UNSAVED', attempts: used };
    }
    if (i < attempts - 1) await sleep(backoffMs[Math.min(i, backoffMs.length - 1)] ?? 0);
  }
  return { status: 'UNSAVED', attempts: used };
}

/** Finish an outstanding recovery record. The record is cleared only once the outcome is known. */
export async function attemptRecovery({ record, storage, key, invoke, ...options }) {
  const outcome = await saveCorrespondenceForProject({ invoke, projectId: record.project_id, text: record.text, ...options });
  if (outcome.status !== 'UNSAVED') clearRecovery(storage, key);
  return { ...outcome, record };
}

/**
 * Decide what a successful creation response means for the original correspondence,
 * and finish the job where it is not confirmed.
 *
 * @returns {Promise<{status: 'NONE'|'SAVED'|'MISMATCH'|'UNSAVED', record?: object}>}
 */
export async function completeCorrespondence({ result, submitted, requestId = null, storage, key, invoke, onRecovering, ...options }) {
  const text = normaliseCorrespondenceText(submitted);
  if (!text) return { status: 'NONE' };
  const fingerprint = correspondenceFingerprint(text);
  if (result?.correspondence_saved === true && result.correspondence_fingerprint === fingerprint) {
    clearRecovery(storage, key);
    return { status: 'SAVED' };
  }
  const record = { v: 1, project_id: result?.project?.id, text, request_id: requestId, at: Date.now() };
  // Written before anything else, so the text survives a closed dialog or a reload.
  writeRecovery(storage, key, record);
  if (typeof onRecovering === 'function') onRecovering();
  return attemptRecovery({ record, storage, key, invoke, ...options });
}