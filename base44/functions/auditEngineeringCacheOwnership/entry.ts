import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { auditEngineeringCacheOwnership } from '../../shared/engineeringCacheOwnership.js';

/**
 * auditEngineeringCacheOwnership (SECURITY-01)
 * Master-admin only. Dry-run by default: reports, per placement-cache entity, how
 * many records are owned, backfillable or unresolved (with reasons). Stamping
 * account_id requires { apply: true, approval: 'SECURITY-01-BACKFILL-APPROVED' }.
 * Never deletes or alters cache content.
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const sessionUser = await base44.auth.me();
    if (!sessionUser) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
    const access = await resolveAccountAccess(base44, sessionUser);
    if (access?.isMasterAdmin !== true) return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
    let body = {};
    try { body = await req.json(); } catch { body = {}; }
    const report = await auditEngineeringCacheOwnership(base44.asServiceRole.entities, {
      apply: body?.apply === true, approval: body?.approval, entity: body?.entity, skip: body?.skip, pageSize: body?.page_size,
    });
    return Response.json(report);
  } catch (error) {
    return Response.json({ error: 'AUDIT_FAILED', message: error?.message || 'Audit failed.' }, { status: 500 });
  }
}