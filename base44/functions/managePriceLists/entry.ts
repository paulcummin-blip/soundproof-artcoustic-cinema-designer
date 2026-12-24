import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { createPriceListAdmin, PRICE_LIST_ACTIONS } from '../../shared/pricing/priceListAdmin.js';
import { PriceListError } from '../../shared/pricing/priceListPolicy.js';

/** ADI-INT-01B. International price lists. Verified master administrators only. */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const access = await resolveAccountAccess(base44, user);
    if (access?.isMasterAdmin !== true) return Response.json({ error: 'Administrator access required.' }, { status: 403 });

    const { action, ...input } = await req.json().catch(() => ({}));
    if (!PRICE_LIST_ACTIONS.includes(action)) return Response.json({ error: 'Unknown action.' }, { status: 400 });
    const admin = createPriceListAdmin({ entities: base44.asServiceRole.entities, actor: user });
    return Response.json(await admin[action](input));
  } catch (error) {
    if (error instanceof PriceListError) return Response.json({ error: error.message, code: error.code }, { status: error.status });
    console.error('managePriceLists', error?.message);
    return Response.json({ error: 'The price list could not be updated. Reload to see what was saved.' }, { status: 500 });
  }
}