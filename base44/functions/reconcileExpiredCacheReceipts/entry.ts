import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { reconcileExpiredCacheReceipts } from '../../shared/reconcileExpiredCacheReceipts.js';

export default async function(req) {
  const client = createClientFromRequest(req);
  const user = await client.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (user.role !== 'admin') return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
  // No request-supplied actor, receipt, grant, scope or assertion of success.
  try {
    const counts = await reconcileExpiredCacheReceipts(client.asServiceRole.entities);
    return Response.json(counts, { status: counts.failed ? 503 : 200 });
  } catch {
    return Response.json({ error: 'CACHE_RECONCILIATION_UNAVAILABLE' }, { status: 503 });
  }
}
