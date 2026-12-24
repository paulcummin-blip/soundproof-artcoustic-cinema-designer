// ADI-INT-01B. The ONE server authority for which prices a session may receive.
// It is decided from the verified Account record and its verified distributor parent.
// Nothing the browser sends names an account, a territory or a list.
import { normaliseTerritory } from '../international/territoryMeasurement.js';
import { digestOf, territoryLabel } from './priceListPolicy.js';

const UK_CODES = new Set(['UK', 'GB', 'UK/IE']);
const DIRECT_OWNER = 'sound-proof';

export const UK_PRICE_LIST = Object.freeze({
  available: true, territory: 'UK', territory_label: 'United Kingdom', currency: 'GBP',
  tax_treatment: 'exclusive', tax_label: 'VAT', tax_rate: 0.2, list_id: null, version: null,
});

const upper = (v) => String(v ?? '').trim().toUpperCase();

/**
 * Which territory's prices apply. `territory: null` with `uk: false` means the account is
 * international but its territory is not established, so no price may be shown.
 * An account with no territory and no international marker is an established UK dealer.
 */
export function pricingTerritory(account, parent = null, userTerritory = null) {
  const own = upper(account?.territory);
  if (own && !UK_CODES.has(own)) return { uk: false, territory: normaliseTerritory(own) };
  const user = upper(userTerritory);
  if (user && !UK_CODES.has(user)) return { uk: false, territory: normaliseTerritory(user) };
  if (own) return { uk: true, territory: 'UK' };
  const international = account?.account_type === 'distributor' || account?.dealer_group === 'INTERNATIONAL'
    || parent?.account_type === 'distributor' || (account?.parent_account_id && !parent);
  return international ? { uk: false, territory: null } : { uk: true, territory: 'UK' };
}

export const ownerKeyFor = (distributorId) => (distributorId ? `distributor:${distributorId}` : DIRECT_OWNER);
export const scopeKeyFor = (distributorId, territory) => `${ownerKeyFor(distributorId)}:${territory}`;

const unavailable = (territory) => ({
  priceList: { available: false, territory: territory || null, territory_label: territoryLabel(territory) || 'your territory', currency: null, tax_treatment: null, tax_label: null, tax_rate: null, list_id: null, version: null },
  prices: null,
});

async function one(entities, name, id) {
  if (!id) return null;
  const rows = await entities[name].filter({ id }, '-created_date', 1);
  return Array.isArray(rows) ? rows[0] || null : null;
}

/** The approved, switched-on list for one scope, verified against its approval. Null when there is none. */
export async function readActiveList(entities, scopeKey) {
  const scopes = await entities.PriceListScope.filter({ scope_key: scopeKey }, '-created_date', 2);
  const scope = Array.isArray(scopes) && scopes.length === 1 ? scopes[0] : null;
  if (!scope?.pricing_enabled || !scope.active_list_id) return null;
  const list = await one(entities, 'PriceList', scope.active_list_id);
  if (!list || list.status !== 'approved' || list.scope_key !== scopeKey || list.approved_digest !== scope.active_digest) return null;
  // The stored prices must still be exactly what was approved.
  return (await digestOf(list, list.entries || [])) === scope.active_digest ? list : null;
}

/**
 * @returns {{ priceList, prices: Map<string, number>|null }} prices is null for the UK, whose
 * amounts are the Product Master's own, and for an unavailable list.
 */
export async function resolvePriceAuthority({ entities, access, projectId = null }) {
  let account; let userTerritory = null;
  if (access.isMasterAdmin === true) {
    // An administrator sees the prices of the project's own account, or the UK catalogue.
    const project = await one(entities, 'Project', projectId);
    if (!project?.account_id) return { priceList: UK_PRICE_LIST, prices: null };
    account = await one(entities, 'Account', project.account_id);
  } else {
    account = await one(entities, 'Account', access.account?.id);
    userTerritory = access.user?.territory || null;
  }
  if (!account) return unavailable(null);
  const parent = await one(entities, 'Account', account.parent_account_id);
  const { uk, territory } = pricingTerritory(account, parent, userTerritory);
  if (uk) return { priceList: UK_PRICE_LIST, prices: null };
  const distributor = account.account_type === 'distributor' ? account : parent?.account_type === 'distributor' ? parent : null;
  if (!territory || distributor?.status === 'suspended' || (account.parent_account_id && !parent)) return unavailable(territory);
  // A distributor's dealers use that distributor's list or none: never another's.
  const list = await readActiveList(entities, scopeKeyFor(distributor?.id, territory));
  if (!list) return unavailable(territory);
  const rate = list.tax_treatment === 'not_added' ? null : list.tax_rate_percent / 100;
  return {
    priceList: { available: true, territory, territory_label: territoryLabel(territory), currency: list.currency, tax_treatment: list.tax_treatment,
      tax_label: list.tax_label ?? null, tax_rate: rate, list_id: list.id, version: list.version },
    // The pricing engine works before tax. An inclusive list is stated net here and the same rate is added back once.
    prices: new Map(list.entries.map((e) => [e.sku, list.tax_treatment === 'inclusive' ? e.price / (1 + rate) : e.price])),
  };
}

/** Catalogue records carrying only the price this session may see. */
export function applyPriceAuthority(products, { priceList, prices }) {
  if (priceList === UK_PRICE_LIST) return products;
  return products.map((p) => ({ ...p, price_ex_vat: prices?.get(p.sku) ?? null }));
}