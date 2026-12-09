// Adapter between controlled engineering writes (sharedEngineeringPersistence) and
// System Health. It turns the bounded failed/recovered events emitted by the write
// recorder into incidents through the existing recorder, using the policy module.
//
// Replaceable placement-cache failures are recorded at low severity and never alert.
// An authoritative write left uncertain alerts once per incident group; a recovery
// marks the matching open incident recovered. Fail-open and fire-and-forget.

import { actorEvidence, classifyEngineeringWriteFailure } from './collaborationFailurePolicy.js';
import { recordCollaborationIncident, recordCollaborationRecovery } from './collaborationIncident.js';
import { createDiagnosticThrottle } from '../sharePilotDiagnostics.js';

const COMPONENT = 'shared_engineering_persistence';
// One bounded window per runtime instance, so a loop of failing writes cannot flood System Health.
const instanceThrottle = createDiagnosticThrottle();

export function createEngineeringIncidentReporter(client, { defer = (promise) => promise, throttle = instanceThrottle } = {}) {
  return (event) => {
    try {
      const actor = actorEvidence({
        originatingAccountId: event.originatingAccountId,
        actingAccountId: event.actingAccountId,
        actingUserId: event.actingUserId,
      });
      const operation = `${event.cacheEntity}.${event.op}`;
      if (event.outcome === 'recovered') {
        defer(recordCollaborationRecovery(client, {
          component: COMPONENT, operation, actor,
          summary: 'An interrupted authoritative engineering write was found landed and settled.',
        }).catch(() => {}));
        return;
      }
      if (event.outcome !== 'failed') return;
      const key = [event.cacheEntity, event.op, event.errorCode, actor.affectedAccountId, event.projectId].join('|');
      if (!throttle(key)) return;
      const classification = classifyEngineeringWriteFailure({
        replaceable: event.replaceable === true, errorCode: event.errorCode, committed: event.committed,
      });
      const upstream = event.upstream?.upstream_status ? ` Upstream HTTP ${event.upstream.upstream_status}.` : '';
      defer(recordCollaborationIncident(client, {
        classification, component: COMPONENT, operation, actor,
        projectId: event.projectId, versionId: event.versionId,
        stage: String(event.errorCode || 'write_failed').toLowerCase(),
        operationId: event.operationId,
        groupingScope: `${COMPONENT}:${event.replaceable ? 'cache' : 'authoritative'}:${event.cacheEntity}`,
        detail: `code=${event.errorCode || 'none'}.${upstream}`,
      }).catch(() => {}));
    } catch { /* reporting never changes the write */ }
  };
}