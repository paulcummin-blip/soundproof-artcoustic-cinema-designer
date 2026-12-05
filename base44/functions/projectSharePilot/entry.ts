import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { secrets, waitUntil } from 'base44:runtime';
import { handlePilot, parseSharedEditingFlag, SHARED_EDITING_ENV, CONTROLLED_SAVE_CUTOVER_ENV } from './handler.js';
import { readSharePilotConfiguration } from '../../shared/pilotShareFlag.js';
import { notifyProjectShared } from '../../shared/shareNotification/notifyProjectShared.js';
import { sendPushover } from '../../shared/shareNotification/pushover.js';
import { recordNotificationFailure } from '../../shared/shareNotification/recordNotificationFailure.js';

import { recordSystemIncident } from '../../shared/systemHealth/incidentRecorder.js';
import { createDiagnosticThrottle } from '../../shared/sharePilotDiagnostics.js';

const diagnosticThrottle = createDiagnosticThrottle();

export default async function (request: Request) {
  const client = createClientFromRequest(request);
  const entities = client.asServiceRole.entities;
  // Read the master switch from the protected SystemConfig singleton on every
  // request. Only an explicitly verified true permits authority checks.
  const pilotConfiguration = await readSharePilotConfiguration(entities);
  // Collaborative editing is a separate server-side switch. Missing, empty or
  // anything other than "true" resolves to disabled (fail closed).
  let sharedEditingEnabled = false;
  let controlledSaveCutoverEnabled = false;
  try {
    sharedEditingEnabled = parseSharedEditingFlag(Deno.env.get(SHARED_EDITING_ENV));
    controlledSaveCutoverEnabled = parseSharedEditingFlag(Deno.env.get(CONTROLLED_SAVE_CUTOVER_ENV));
  } catch {
    sharedEditingEnabled = false;
  }
  // NOTIFY-01: runs after the response is sent, after a grant became active.
  const notify = ({ pair, grantId, generation }) => {
    waitUntil(notifyProjectShared({
      entities, pair, grantId, generation,
      send: (message) => sendPushover({
        ...message,
        token: secrets.get('PUSHOVER_APP_TOKEN'),
        user: secrets.get('PUSHOVER_USER_KEY'),
      }),
      onFailure: (failure) => recordNotificationFailure(client, failure),
    }));
  };
  // HEALTH-13A: bounded administrator-visible evidence of the first failed check.
  // Low severity (never an alert e-mail), throttled, and never able to affect the response.
  const diagnose = (d) => {
    if (d.upstream_status === 429) {
      // Retain one correlated log for each action/stage in a throttle window.
      // Do not query or write incident entities from the saturated path.
      if (diagnosticThrottle(`rate-limit|${d.action}|${d.stage}|${d.account_id}|${d.project_id}`)) {
        console.warn(JSON.stringify({ event: 'project_share_rate_limit', summary: d.summary }));
      }
      return;
    }
    if (!diagnosticThrottle(`${d.action}|${d.stage}|${d.http_status}|${d.error_code}|${d.upstream_kind}|${d.upstream_status}|${d.account_id}|${d.project_id}`)) return;
    waitUntil(recordSystemIncident(client, {
      component: 'share_pilot',
      operation: `projectSharePilot:${d.action}`,
      error_code: d.error_code,
      severity: 'low',
      account_id: d.account_id,
      project_id: d.project_id,
      http_status: d.http_status,
      operation_id: d.correlation_id,
      stage_failed: d.stage,
      grouping_scope: `share_pilot:${d.action}:${d.stage}`,
      diagnostic_summary: d.summary,
      error_detail: d.summary,
    }).catch(() => {}));
  };
  return handlePilot(request, {
    enabled: pilotConfiguration.status === 'enabled',
    pilotConfiguration,
    diagnose,
    sharedEditingEnabled,
    controlledSaveCutoverEnabled,
    authenticate: () => client.auth.me(),
    service: () => entities,
    notify,
  });
}