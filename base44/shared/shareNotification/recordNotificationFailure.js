import { recordSystemIncident } from '../systemHealth/incidentRecorder.js';

// Records a delivery failure in System Health at LOW severity. Low severity
// never triggers the alert email path, and this module never sends a push, so
// a failing notification cannot cause a notification loop.
export async function recordNotificationFailure(client, { detail, projectId, accountId }) {
  try {
    await recordSystemIncident(client, {
      component: 'share_notification',
      operation: 'pushover_delivery',
      error_code: 'SHARE_NOTIFICATION_FAILED',
      severity: 'low',
      account_id: accountId ?? null,
      project_id: projectId ?? null,
      grouping_scope: 'share_notification',
      diagnostic_summary: 'Pushover delivery failed after project sharing had already succeeded. Sharing is unaffected.',
      error_detail: String(detail || '').slice(0, 300),
      data_committed: true,
      data_integrity_summary: 'Project sharing completed normally; only the notification failed.',
    });
  } catch { /* reporting must never affect sharing */ }
}