import { base44 } from '@/api/base44Client';
import { hasRateLimit } from '../../lib/rateLimitCoordination.js';
import { frontendBuildId, reportClientFailure, shouldDeferMonitoring } from './clientExperienceMonitor.js';
import { diagnoseSave, trackSaveEvidence } from '@/components/state/saveReliabilityEvidence';

const LIMIT = 20;
const STORAGE_KEY = 'soundproof-pending-save-measurements-v1';
const MAX_AGE_MS = 5 * 60 * 1000;

function readPending() {
  try {
    const entries = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
    return entries.filter(entry => Date.now() - entry.queuedAt < MAX_AGE_MS).slice(-LIMIT * 2);
  } catch {
    return [];
  }
}

let pending = readPending();

function persistPending() {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending)); } catch { /* Best effort. */ }
}
let timer;
let sending = false;

function schedule() {
  if (!timer && pending.length) timer = setTimeout(flush, pending.length >= LIMIT ? 0 : 15000);
}

async function flush() {
  timer = null;
  if (sending || !pending.length) return;
  if (shouldDeferMonitoring()) { timer = setTimeout(flush, 15000); return; }
  pending = pending.filter(entry => Date.now() - entry.queuedAt < MAX_AGE_MS);
  const samples = pending.splice(0, LIMIT).map(({ sample }) => sample);
  // Once handed off, an uncertain submission is never replayed.
  persistPending();
  if (!samples.length) return;
  sending = true;
  try {
    await base44.functions.invoke('manageMonitoredOperation', { action: 'save_reliability_batch', samples });
  } catch {
    // Delivery is best effort. Never replay an uncertain telemetry submission.
  } finally {
    sending = false;
    schedule();
  }
}

export function beginSaveMeasurement(projectId, versionId, source, baseline) {
  const start = performance.now();
  let observer = trackSaveEvidence(baseline);
  let finished = false;
  const finish = (completed, error) => {
    if (finished) return;
    finished = true;
    observer.stop();
    try {
      // Editing authority unavailable: no write was admitted, so this is not a save outcome.
      if (!projectId || !versionId || hasRateLimit(error) || error?.editingUnavailable === true) return;
      const diagnosis = diagnoseSave(observer.evidence, error, completed);
      const outcome = diagnosis.outcome;
      if (completed && outcome === "cancelled" && !observer.evidence.dispatched && !observer.evidence.superseded) return;
      const elapsed_ms = Math.max(0, Math.round(performance.now() - start));
      const reconciliation_count = observer.evidence.reconciled;
      // The conditional writer never automatically retries a write.
      const retry_count = 0;
      const operation_id = crypto.randomUUID();
      const sample = { operation_id, project_id: projectId, version_id: versionId,
        source, outcome, elapsed_ms, retry_count, reconciliation_count,
        write_attempted: diagnosis.writeAttempted, writes_acknowledged: diagnosis.writesAcknowledged,
        failure_class: diagnosis.failureClass, failure_reason: diagnosis.reason, reconciliation_result: diagnosis.reconciliation,
        runtime_environment: /preview|sandbox|localhost/.test(location.hostname) ? "preview" : "production",
        frontend_build_id: frontendBuildId };
      pending.push({ sample, queuedAt: Date.now() });
      if (pending.length > LIMIT * 2) pending.shift();
      persistPending();
      schedule();
      if (source !== "electronic" && (outcome === 'failed' || outcome === 'unresolved')) {
        reportClientFailure({
          code: outcome === 'failed' ? 'DESIGN_SAVE_FAILED' : 'DESIGN_SAVE_UNRESOLVED',
          operation: `design-save-${source}`, projectId, versionId,
          detail: `Outcome: ${outcome}. Class: ${diagnosis.failureClass}. Reason: ${diagnosis.reason}. Write attempted: ${diagnosis.writeAttempted ? 'yes' : 'no'}. Writes acknowledged: ${diagnosis.writesAcknowledged}. Reconciliation: ${diagnosis.reconciliation}. Duration: ${elapsed_ms} ms. Reconciliation attempts: ${reconciliation_count}. Save measurement: ${operation_id}.`,
        });
      }
    } catch {
      // Telemetry must never change the save result.
    }
  };
  finish.attachBaseline = nextBaseline => {
    observer.stop();
    observer = trackSaveEvidence(nextBaseline);
  };
  return finish;
}

schedule();