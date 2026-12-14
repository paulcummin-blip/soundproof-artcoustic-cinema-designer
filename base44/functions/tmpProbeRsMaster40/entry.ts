import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { resolveRicherSoundsMasterAccount } from '../../shared/richerSoundsAdminAuthority.js';
import { readAlertConfig } from '../../shared/systemHealth/incidentIdentityResolver.js';

export default async function(req: Request) {
  const base44 = createClientFromRequest(req);
  const out: Record<string, unknown> = {};
  try {
    const m = await resolveRicherSoundsMasterAccount(base44.asServiceRole);
    out.master = m ? { accountId: m.accountId, name: m.account?.name } : null;
  } catch (e) {
    out.error = String((e as any)?.message || e);
    out.status = (e as any)?.response?.status || (e as any)?.status || null;
  }
  try {
    const cfg = await readAlertConfig(base44);
    out.alertConfigReadable = true;
    out.alertsEnabled = cfg.enabled;
    out.recipientCount = cfg.recipients.length;
  } catch (e) { out.alertError = String((e as any)?.message || e); }
  try {
    const rows = await base44.asServiceRole.entities.SystemHealthIncident.filter({ incident_status: 'open' }, '-last_detected_at', 1);
    out.incidentReadOk = Array.isArray(rows);
  } catch (e) { out.incidentReadError = String((e as any)?.message || e); }
  return Response.json(out);
}