import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { secrets, waitUntil } from 'base44:runtime';
import { handlePilot, parseSharedEditingFlag, SHARED_EDITING_ENV, CONTROLLED_SAVE_CUTOVER_ENV } from './handler.js';
import { readSharePilotConfiguration } from '../../shared/pilotShareFlag.js';
import { notifyProjectShared } from '../../shared/shareNotification/notifyProjectShared.js';
import { sendPushover } from '../../shared/shareNotification/pushover.js';
import { recordNotificationFailure } from '../../shared/shareNotification/recordNotificationFailure.js';

import { recordSystemIncident } from '../../shared/systemHealth/incidentRecorder.js';
import { createDiagnosticThrottle } from '../../shared/sharePilotDiagnostics.js';
import { actorEvidence, classifyShareFailure } from '../../shared/systemHealth/collaborationFailurePolicy.js';
import { recordCollaborationIncident, recordCollaborationRecovery } from '../../shared/systemHealth/collaborationIncident.js';
import { readLeaseEvidence } from '../../shared/systemHealth/leaseEvidence.js';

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
    // The originating dealer (project owner) is the affected account; the acting
    // account and user are evidence. Anything not yet verified is recorded as Unknown.
    const actor = actorEvidence({ originatingAccountId: d.owner_account_id, actingAccountId: d.account_id, actingUserId: d.acting_user_id });
    // A failed renew or release is judged by its effect on the dealer, so one bounded
    // read-only look at editing control is taken first (service failures only).
    waitUntil((async () => {
      const evidence = await readLeaseEvidence(entities, d);
      const classification = classifyShareFailure(d, evidence);
      if (classification.genuine) {
        // A genuine service or persistence failure. Severity decides whether the existing
        // pipeline alerts; expected refusals and contention never reach this branch.
        return recordCollaborationIncident(client, {
          classification, component: 'share_pilot', operation: `projectSharePilot:${d.action}`,
          actor, projectId: d.project_id, versionId: d.version_id, stage: d.stage,
          operationId: d.correlation_id, httpStatus: d.http_status,
          groupingScope: `share_pilot:${d.action}:${d.stage}:${classification.error_code}`, detail: d.summary,
        });
      }
      return recordSystemIncident(client, {
        component: 'share_pilot',
        operation: `projectSharePilot:${d.action}`,
        error_code: d.error_code,
        severity: 'low',
        account_id: actor.affectedAccountId,
        project_id: d.project_id,
        version_id: d.version_id,
        http_status: d.http_status,
        operation_id: d.correlation_id,
        stage_failed: d.stage,
        grouping_scope: `share_pilot:${d.action}:${d.stage}`,
        diagnostic_summary: `${d.summary} ${actor.summary}`.slice(0, 900),
        error_detail: d.summary,
      });
    })().catch(() => {}));
  };
  // A pending authoritative write was proven and released: mark its open incident recovered.
  const onRecovery = (d) => {
    const actor = actorEvidence({ originatingAccountId: d.owner_account_id, actingAccountId: d.account_id, actingUserId: d.acting_user_id });
    waitUntil(recordCollaborationRecovery(client, {
      component: 'share_pilot', operation: 'projectSharePilot:recover', actor,
      summary: 'The pending authoritative write was proven from stored records and released by recovery.',
    }).catch(() => {}));
  };
  const response = await handlePilot(request, {
    enabled: pilotConfiguration.status === 'enabled',
    pilotConfiguration,
    diagnose,
    onRecovery,
    sharedEditingEnabled,
    controlledSaveCutoverEnabled,
    authenticate: () => client.auth.me(),
    service: () => entities,
    notify,
  });
  // Distinguish preview builds that support verified proposal receipts from
  // older handlers without exposing actors, sessions or any document data.
  response.headers.set('X-Document-Receipt-Protocol', '2');
  return response;
}