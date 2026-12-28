/**
 * GUARDIAN-02 — the scheduled, read-only incident monitor.
 *
 * Each run takes the next bounded batch of occurrences after a stored cursor,
 * applies the existing diagnostic rules, and appends one assessment for each.
 * It uses no AI and can reach only what its store exposes. The optional cost
 * monitor uses the existing controlled System Health administrator alert path.
 *
 * Interruption: an assessment is written before the cursor moves past it, and an
 * occurrence that already has one is skipped, so a run that stops anywhere is
 * simply continued by the next.
 */

import { evaluateMonitorRun, isInFlight, readControlState } from './oversight.js';
import { buildEvidence, evidenceReference, isGuardianOriginated } from './evidence.js';
import { sanitiseText } from './records.js';
import { assessOccurrence } from './diagnosticRules.js';
import { failureSignature, impactOf, recoveryEvidenceTypes, recoveryOf, recurrenceOf } from './patterns.js';
import { DIAGNOSTIC_RULES_VERSION, GUARDIAN_VERSION, LIMITS } from './policy.js';
import { MONITOR_INTERVAL_MINUTES, monitoringHealth } from '../systemHealth/guardianWatch.js';

export const MONITOR_LIMITS = Object.freeze({
  batch: 50,
  /** Gives the recorder time to finish writing and linking an occurrence. */
  settleMs: 2 * 60000,
  /** Shorter than the interval, longer than a function may run. */
  leaseMs: 10 * 60000,
  /** How far back the very first run looks. Older history is never scanned. */
  firstLookbackMs: 24 * 3600000,
  recurrenceWindowMs: 7 * 86400000,
  relatedRows: 200,
  attempts: 3,
  controlCheckEvery: 10,
});

export function createGuardianMonitor({ store, now = () => Date.now(), random = () => crypto.randomUUID(), assess = assessOccurrence, monitorSpend = null }) {
  const isoAt = (ms) => new Date(ms).toISOString();

  /** Reads made once per run and shared by the occurrences that need them. */
  function evidenceReader() {
    const related = new Map();
    const since = isoAt(now() - MONITOR_LIMITS.recurrenceWindowMs);
    return {
      related(occ) {
        const key = JSON.stringify([occ.operation, occ.error_code, occ.runtime_environment]);
        if (!related.has(key)) related.set(key, store.listRelatedOccurrences(occ, since, MONITOR_LIMITS.relatedRows));
        return related.get(key);
      },
      operations(occ) {
        const types = recoveryEvidenceTypes(occ);
        return occ.project_id && types.length ? store.listCompletedOperations(occ.project_id, types, occ.timestamp) : [];
      },
    };
  }

  function baseRecord({ occ, incident, prior, control }) {
    const at = isoAt(now());
    const attempt = prior.length + 1;
    const latest = [...prior].sort((a, b) => (a.requested_at < b.requested_at ? 1 : -1))[0];
    return {
      assessment_id: `gdn-auto-${occ.id}-${attempt}`,
      incident_id: occ.incident_id || 'unlinked',
      occurrence_id: occ.id,
      incident_reference: occ.incident_reference || incident?.incident_reference || null,
      requested_at: at,
      completed_at: at,
      trigger_type: 'automatic_monitoring',
      authority_level: readControlState(control).authorityLevel,
      guardian_version: GUARDIAN_VERSION,
      diagnostic_rules_version: DIAGNOSTIC_RULES_VERSION,
      attempt_number: attempt,
      supersedes_assessment_id: latest?.assessment_id || null,
      ai_state: 'not_requested',
      review_state: 'unreviewed',
    };
  }

  function completedRecord({ occ, incident, related, operations }) {
    const finding = assess(occ);
    const evidence = buildEvidence({ incident, occurrence: occ });
    const signature = failureSignature(occ, finding.rule);
    const matches = signature ? related.filter((row) => failureSignature(row, assess(row).rule) === signature) : [];
    const text = (value) => sanitiseText(value, LIMITS.maxFindingChars);
    return {
      status: 'completed',
      evidence,
      evidence_reference: evidenceReference(evidence),
      pattern: {
        impact: impactOf(occ, finding.rule),
        recovery: recoveryOf(occ, { incident, operations, matches }),
        ...recurrenceOf(signature, matches),
      },
      deterministic_rule: finding.rule,
      deterministic_finding: text(finding.finding),
      deterministic_evidence: text(finding.evidence),
      deterministic_unknown: text(finding.unknown),
      deterministic_next: text(finding.next),
      deterministic_correction: text(finding.correction),
      findings_source: 'server_rules',
    };
  }

  async function readControl() {
    try { return { control: await store.readControl(), available: true }; } catch { return { control: null, available: false }; }
  }

  /** Works through one batch, updating `progress` as each occurrence is settled. */
  async function work(progress) {
    const fresh = await store.listOccurrencesAfter(progress, isoAt(now() - MONITOR_LIMITS.settleMs), MONITOR_LIMITS.batch);
    const retries = progress.retry_ids.length ? await store.readOccurrences(progress.retry_ids) : [];
    const rows = [...retries, ...fresh.filter((row) => !progress.retry_ids.includes(row.id))];
    if (!rows.length) return null;

    const existing = await store.listAssessmentsFor(rows.map((row) => row.id));
    const incidents = new Map((await store.readIncidents(rows.map((row) => row.incident_id))).map((row) => [row.id, row]));
    const reader = evidenceReader();
    const retrying = new Set(retries.map((row) => row.id));
    let control = null;

    for (const [index, occ] of rows.entries()) {
      if (index % MONITOR_LIMITS.controlCheckEvery === 0) {
        const read = await readControl();
        const decision = evaluateMonitorRun(read);
        if (!decision.allowed) return decision.code;
        control = read.control;
      }
      const prior = existing.filter((row) => row.occurrence_id === occ.id);
      const settled = prior.some((row) => row.status === 'completed' || isInFlight(row, now()));
      const exhausted = prior.filter((row) => row.status === 'failed' && row.trigger_type === 'automatic_monitoring').length >= MONITOR_LIMITS.attempts;
      let failed = false;

      if (occ.test_run_id || isGuardianOriginated(null, occ) || settled || exhausted) {
        progress.skipped += 1;
      } else {
        const incident = incidents.get(occ.incident_id) || null;
        // A read failure is a monitoring failure and stops the run. Only a failure
        // to assess the evidence that was read is a failed assessment.
        const [related, operations] = await Promise.all([reader.related(occ), reader.operations(occ)]);
        let result;
        try {
          result = completedRecord({ occ, incident, related, operations });
        } catch {
          failed = true;
          result = { status: 'failed', failure_reason: 'assessment_error' };
        }
        await store.createAssessment({ ...baseRecord({ occ, incident, prior, control }), ...result });
        if (failed) progress.failed += 1;
        else {
          progress.assessed += 1;
          progress.last_assessed_occurrence_id = occ.id;
          progress.last_assessed_at = isoAt(now());
        }
      }

      const again = failed && prior.length + 1 < MONITOR_LIMITS.attempts;
      progress.retry_ids = [...progress.retry_ids.filter((id) => id !== occ.id), ...(again ? [occ.id] : [])];
      if (!retrying.has(occ.id)) {
        progress.cursor_ids = occ.timestamp === progress.cursor_at ? [...progress.cursor_ids, occ.id] : [occ.id];
        progress.cursor_at = occ.timestamp;
      }
    }
    return null;
  }

  return {
    async run() {
      const startedMs = now();
      const at = isoAt(startedMs);
      const from = isoAt(startedMs - MONITOR_LIMITS.firstLookbackMs);
      const state = await store.readState() || await store.createState({
        record_key: 'guardian_monitor', run_token: null, lease_expires_at: null, monitoring_from: from, cursor_at: from, cursor_ids: [], retry_ids: [],
        last_attempt_at: null, last_success_at: null, last_outcome: null, consecutive_failures: 0, interrupted_runs: 0, failed_assessments: 0, health_alert_at: null,
      });

      const decision = evaluateMonitorRun(await readControl());
      if (!decision.allowed) {
        const paused = decision.code === 'guardian_paused';
        await store.updateState(state.id, {
          last_attempt_at: at, last_outcome: paused ? 'paused' : 'blocked', last_failure_reason: decision.code,
          consecutive_failures: paused ? 0 : (state.consecutive_failures || 0) + 1,
        });
        return { outcome: paused ? 'paused' : 'blocked', reason: decision.code };
      }

      const token = String(random());
      const interrupted = Boolean(state.run_token);
      const failures = (state.consecutive_failures || 0) + (interrupted ? 1 : 0);
      const claimed = await store.claimRun(state.id, at, {
        run_token: token, lease_expires_at: isoAt(startedMs + MONITOR_LIMITS.leaseMs), last_attempt_at: at, last_outcome: 'running',
        consecutive_failures: failures, interrupted_runs: (state.interrupted_runs || 0) + (interrupted ? 1 : 0),
      });
      if (!claimed) return { outcome: 'already_running' };

      const progress = {
        cursor_at: state.cursor_at, cursor_ids: state.cursor_ids || [], retry_ids: state.retry_ids || [],
        last_assessed_occurrence_id: state.last_assessed_occurrence_id || null, last_assessed_at: state.last_assessed_at || null,
        assessed: 0, skipped: 0, failed: 0,
      };
      let stopped = null;
      let broke = false;
      let cost = null;
      try {
        stopped = await work(progress);
        if (!stopped && monitorSpend) cost = await monitorSpend(async () => evaluateMonitorRun(await readControl()).allowed);
      } catch { broke = true; }

      const outcome = broke ? 'failed' : stopped === 'guardian_paused' ? 'paused' : stopped ? 'blocked' : 'completed';
      const { assessed, skipped, failed, ...position } = progress;
      const ok = outcome === 'completed' || outcome === 'paused';
      const kept = await store.finishRun(state.id, token, {
        ...position,
        run_token: null,
        lease_expires_at: null,
        last_outcome: outcome,
        last_failure_reason: broke ? 'monitoring_storage_unavailable' : stopped,
        consecutive_failures: ok ? 0 : failures + 1,
        ...(outcome === 'completed' ? { last_success_at: isoAt(now()) } : {}),
        failed_assessments: (state.failed_assessments || 0) + failed,
        last_run: { assessed, skipped, failed, duration_ms: now() - startedMs },
      });
      return { outcome: kept ? outcome : 'lease_lost', assessed, skipped, failed, ...(cost ? { document_spend: cost } : {}) };
    },

    /** Guardian's own condition, derived from its records and the clock. */
    async describe() {
      const [state, { control }] = await Promise.all([store.readState(), readControl()]);
      const health = monitoringHealth({ state, paused: control?.enabled === false, nowMs: now() });
      const waiting = state ? await store.listOccurrencesAfter(state, isoAt(now()), 101) : [];
      const outstanding = waiting.filter((row) => !row.test_run_id && !isGuardianOriginated(null, row)).length;
      return {
        health,
        intervalMinutes: MONITOR_INTERVAL_MINUTES,
        lastAttemptAt: state?.last_attempt_at || null,
        lastSuccessAt: state?.last_success_at || null,
        lastOutcome: state?.last_outcome || null,
        lastFailureReason: state?.last_failure_reason || null,
        lastAssessedOccurrenceId: state?.last_assessed_occurrence_id || null,
        lastAssessedAt: state?.last_assessed_at || null,
        monitoringFrom: state?.monitoring_from || null,
        outstanding,
        outstandingCapped: waiting.length > 100,
        awaitingRetry: state?.retry_ids?.length || 0,
        failedAssessments: state?.failed_assessments || 0,
        consecutiveFailures: state?.consecutive_failures || 0,
        interruptedRuns: state?.interrupted_runs || 0,
        reportedAt: state?.health_alert_at || null,
      };
    },
  };
}