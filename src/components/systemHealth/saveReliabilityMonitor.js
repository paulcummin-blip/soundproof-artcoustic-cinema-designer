import { base44 } from '@/api/base44Client';
import { frontendBuildId, reportClientFailure } from './clientExperienceMonitor.js';
import { saveOutcome, trackSaveEvidence } from '@/components/state/saveReliabilityEvidence';

const LIMIT = 20;
let pending = [];
let timer;
let sending = false;

function schedule() {
  if (!timer && pending.length) timer = setTimeout(flush, pending.length >= LIMIT ? 0 : 15000);
}

async function flush() {
  timer = null;
  if (sending || !pending.length) return;
  const samples = pending.splice(0, LIMIT);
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
  const observer = trackSaveEvidence(baseline);
  let finished = false;
  return (completed, error) => {
    if (finished) return;
    finished = true;
    observer.stop();
    try {
      if (!projectId || !versionId) return;
      const outcome = saveOutcome(observer.evidence, error, completed);
      const elapsed_ms = Math.max(0, Math.round(performance.now() - start));
      const reconciliation_count = observer.evidence.reconciled;
      // The conditional writer never automatically retries a write.
      const retry_count = 0;
      const operation_id = crypto.randomUUID();
      const sample = { operation_id, project_id: projectId, version_id: versionId,
        source, outcome, elapsed_ms, retry_count, reconciliation_count,
        runtime_environment: /preview|sandbox|localhost/.test(location.hostname) ? "preview" : "production",
        frontend_build_id: frontendBuildId };
      pending.push(sample);
      if (pending.length > LIMIT * 2) pending.shift();
      schedule();
      if (outcome === 'failed' || outcome === 'unresolved') {
        reportClientFailure({
          code: outcome === 'failed' ? 'DESIGN_SAVE_FAILED' : 'DESIGN_SAVE_UNRESOLVED',
          operation: `design-save-${source}`, projectId, versionId,
          detail: `Outcome: ${outcome}. Duration: ${elapsed_ms} ms. Reconciliation attempts: ${reconciliation_count}. Save measurement: ${operation_id}.`,
        });
      }
    } catch {
      // Telemetry must never change the save result.
    }
  };
}
