import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { createGuardianMonitor } from '../../shared/guardian/monitor.js';
import { monitorDocumentSpend, referenceFx } from '../../shared/guardian/documentSpend.js';
import { createDocumentSpendStore } from '../../shared/guardian/documentSpendStore.js';
import { createMonitorStore } from '../../shared/guardian/monitorStore.js';

/**
 * GUARDIAN-02 — one scheduled monitoring run.
 *
 * Called by the Guardian Monitoring workflow. It takes no instruction from the
 * request: no entity, query, identifier or option can be passed in. The monitor
 * receives the restricted store only, never this client.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const result = await createGuardianMonitor({ store: createMonitorStore(base44), monitorSpend: allowed => monitorDocumentSpend(createDocumentSpendStore(base44), { allowed, gbpPerUsd: referenceFx(globalThis.Deno?.env?.get('SOUND_PROOF_USD_TO_GBP')) }) }).run();
    return Response.json(result, { status: result.outcome === 'failed' ? 500 : 200 });
  } catch (error) {
    // The independent watchdog reports a monitor that stops completing.
    console.error(`[guardian] monitoring run could not start: ${error?.message || error}`);
    return Response.json({ error: 'Guardian monitoring could not run.' }, { status: 500 });
  }
}