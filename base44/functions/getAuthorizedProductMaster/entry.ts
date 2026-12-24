import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { applyPriceAuthority, resolvePriceAuthority, UK_PRICE_LIST } from '../../shared/pricing/priceAuthority.js';

function forbidden() {
  const error = new Error('FORBIDDEN');
  error.code = 'FORBIDDEN';
  throw error;
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const sessionUser = await base44.auth.me();
    if (!sessionUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const context = await resolveAccountAccess(base44, sessionUser);
    const canEdit = sessionUser.role === 'admin' || context?.capabilities?.masterAdmin === true;
    const canUseSoundProof = context?.capabilities?.soundProof === true;
    const canViewPrices = canEdit || context?.capabilities?.priceList === true;

    if (!context?.allowed || (!canUseSoundProof && !canViewPrices)) forbidden();

    // Only an administrator's project_id is read: it selects the owning account, whose
    // record decides the prices. A dealer's prices never depend on the request.
    const { project_id } = await req.json().catch(() => ({}));
    const entities = base44.asServiceRole.entities;
    const [products, authority] = await Promise.all([
      entities.ProductPrice.filter({ trashed: { $ne: true } }, 'selector_order', 500),
      canViewPrices
        ? resolvePriceAuthority({ entities, access: context, projectId: canEdit && typeof project_id === 'string' ? project_id : null })
        : null,
    ]);
    const records = Array.isArray(products) ? products : [];

    return Response.json({
      products: authority
        ? applyPriceAuthority(records, authority)
        : records.map(({ price_ex_vat: _redactedPrice, ...redacted }) => redacted),
      // International amounts are never written back into the UK Product Master.
      can_edit: canEdit && authority?.priceList === UK_PRICE_LIST,
      can_view_prices: canViewPrices,
      price_list: authority?.priceList || null,
      territory: authority?.priceList.territory || context.account?.territory || context.user?.territory || 'UK',
    });
  } catch (error) {
    if (error?.code === 'FORBIDDEN' || error?.message === 'FORBIDDEN') {
      return Response.json({ error: 'Product catalogue access is not enabled for this login.' }, { status: 403 });
    }
    return Response.json({ error: error?.message || 'Unable to load the Product Master.' }, { status: 500 });
  }
}