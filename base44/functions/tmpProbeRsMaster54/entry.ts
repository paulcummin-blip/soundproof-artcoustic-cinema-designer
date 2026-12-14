import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveRicherSoundsMasterAccount } from '../../shared/richerSoundsAdminAuthority.js';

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
  return Response.json(out);
}