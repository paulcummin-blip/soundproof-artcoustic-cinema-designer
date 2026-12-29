import { list } from './documentSpend.js';
import { recordSystemIncident } from '../systemHealth/incidentRecorder.js';
import { computeNotificationGroupKey } from '../systemHealth/notificationGroupKey.js';

export function createDocumentSpendStore(base44) {
  const E = base44.asServiceRole.entities;
  const groupKey = row => computeNotificationGroupKey({
    failure_mechanism: 'DOCUMENT_API_COST_EXCEEDED:' + row.document_key,
    runtime_environment: row.runtime_environment, account_id: row.account_id
  });
  return Object.freeze({
    pending: async limit => list(await E.DocumentApiSpend.filter({ monitor_state: 'pending' }, 'created_date', limit)),
    rows: async (key, env) => list(await E.DocumentApiSpend.filter({ document_key: key, runtime_environment: env }, 'created_date', 500)),
    alreadyAlerted: async row => {
      const groups = list(await E.SystemHealthIncident.filter({ notification_group_key: groupKey(row) }, '-created_date', 10));
      return groups.some(g => ['sent','not_required'].includes(g.notification_status));
    },
    alert: async (row, cost) => {
      const result = await recordSystemIncident(base44, {
        component: 'document_cost', operation: 'document_api_spend',
        error_code: 'DOCUMENT_API_COST_EXCEEDED', severity: 'high',
        account_id: row.account_id, project_id: row.project_id, version_id: row.version_id,
        runtime_environment: row.runtime_environment, error_detail: 'costdoc:' + row.document_key,
        diagnostic_summary: (row.document_type === 'technical_report' ? 'Technical Report' : 'Client Proposal') +
          ': recorded OpenAI token usage ' + (cost.complete ? 'estimated at ' : 'known lower bound ') +
          '£' + (cost.lower_pence / 100).toFixed(3) + ' across ' + cost.calls +
          ' writer calls; £0.50 limit exceeded. USD/GBP ' + cost.gbp_per_usd +
          '; rates as of ' + cost.price_as_of + '. Not an invoice; missing usage: ' + cost.unknown + '.',
        user_blocked: false, workaround_available: null,
        cause_summary: 'Document API cost threshold exceeded; no engineering or dealer disruption established.',
      });
      return result?.recorded === true && ['sent','not_required'].includes(result.notification_status);
    },
    review: (row, estimate) => E.DocumentApiSpend.updateMany({ id: row.id, monitor_state: 'pending' }, { $set: {
      monitor_state: 'reviewed', reviewed_at: new Date().toISOString(), estimate,
    }}),
  });
}
