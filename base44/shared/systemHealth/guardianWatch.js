/**
 * GUARDIAN-02 — independent watch over Guardian's own scheduled monitor.
 *
 * Called by the existing System Health Watchdog, on its own five-minute
 * schedule, so a stopped Guardian is noticed by something other than Guardian.
 * Deliberately imports nothing from base44/shared/guardian: a broken Guardian
 * module can never break the watchdog or incident capture.
 *
 * One report at most in 24 hours, claimed atomically before it is recorded. The
 * incident carries the component "guardian", which Guardian never assesses, so a
 * monitoring failure can never feed itself.
 */

export const MONITOR_INTERVAL_MINUTES = 15;
/** Three missed runs. One late or skipped run is not a stall. */
export const STALL_AFTER_MS = 3 * MONITOR_INTERVAL_MINUTES * 60000;
export const FAILURES_BEFORE_ALERT = 3;
const REPORT_INTERVAL_MS = 24 * 3600000;

const first = (page) => (Array.isArray(page) ? page : page?.items || [])[0] || null;

/** not_started | paused | stalled | failing | active */
export function monitoringHealth({ state, paused, nowMs }) {
  if (!state) return 'not_started';
  if (paused) return 'paused';
  const last = Date.parse(state.last_attempt_at || '');
  if (!Number.isFinite(last) || nowMs - last > STALL_AFTER_MS) return 'stalled';
  return (state.consecutive_failures || 0) >= FAILURES_BEFORE_ALERT ? 'failing' : 'active';
}

export async function checkGuardianMonitor(base44, nowMs, record) {
  const E = base44.asServiceRole.entities;
  const state = first(await E.GuardianMonitorState.filter({ record_key: 'guardian_monitor' }, 'created_date', 1));
  if (!state) return { health: 'not_started', reported: false };
  const control = first(await E.GuardianControl.filter({ record_key: 'guardian' }, '-created_date', 1));
  const health = monitoringHealth({ state, paused: control?.enabled === false, nowMs });
  if (health !== 'stalled' && health !== 'failing') return { health, reported: false };

  const previous = state.health_alert_at || null;
  if (previous && nowMs - Date.parse(previous) < REPORT_INTERVAL_MS) return { health, reported: false };
  const at = new Date(nowMs).toISOString();
  const claim = await E.GuardianMonitorState.updateMany({ id: state.id, health_alert_at: previous }, { $set: { health_alert_at: at } });
  if (claim?.updated !== 1) return { health, reported: false };

  const stalled = health === 'stalled';
  const result = await record(base44, {
    component: 'guardian',
    operation: 'guardian:monitor',
    error_code: stalled ? 'GUARDIAN_MONITORING_STALLED' : 'GUARDIAN_MONITORING_FAILING',
    severity: 'high',
    runtime_environment: 'production',
    user_blocked: false,
    workaround_available: null,
    cause_classification: 'unknown',
    cause_summary: 'The watchdog established that Guardian monitoring is not completing. It did not establish why.',
    diagnostic_summary: stalled
      ? `Guardian monitoring has not run since ${state.last_attempt_at || 'it was started'}. System Health recording and dealer-impact alerts are unaffected.`
      : `Guardian monitoring has failed ${state.consecutive_failures} times in a row. System Health recording and dealer-impact alerts are unaffected.`,
  });
  if (!result?.recorded) {
    // Not recorded, so the next watchdog run may try again.
    await E.GuardianMonitorState.updateMany({ id: state.id, health_alert_at: at }, { $set: { health_alert_at: previous } });
    return { health, reported: false };
  }
  return { health, reported: true };
}