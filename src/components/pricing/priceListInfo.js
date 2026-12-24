// ADI-INT-01B. How the browser presents the price list the server authorised.
// The server decides which list applies (base44/shared/pricing/priceAuthority.js).
// This module only words and formats it, and never selects a list or a currency.

const UK_CODES = new Set(['UK', 'GB', 'UK/IE']);
const upper = (value) => String(value ?? '').trim().toUpperCase();

const UK = Object.freeze({ available: true, territory: 'UK', territory_label: 'United Kingdom', currency: 'GBP', list_id: null });
const unavailable = (territory) => ({ available: false, territory: territory || null, territory_label: territory || 'your territory', currency: null, list_id: null });

/** True when an account is priced from the UK Product Master. Mirrors the server rule. */
export function isUkPricedAccount(account, parent = null) {
  const own = upper(account?.territory);
  if (own) return UK_CODES.has(own);
  return !(account?.account_type === 'distributor' || account?.dealer_group === 'INTERNATIONAL'
    || parent?.account_type === 'distributor' || (account?.parent_account_id && !parent));
}

/** The list to present. Until the server answers, only an established UK session reads as UK. */
export function presentedPriceList(serverList, sessionTerritory) {
  if (serverList) return serverList;
  const territory = upper(sessionTerritory);
  return !territory || UK_CODES.has(territory) ? UK : unavailable(territory);
}

/** The international terms a calculation is made on, or null for the UK. */
export function internationalTerms(list) {
  if (!list?.available || !list.list_id) return null;
  const { list_id, version, tax_treatment, tax_label, tax_rate } = list;
  return { list_id, version, tax_treatment, tax_label, tax_rate };
}

/** "inc VAT", "ex GST" or "tax not included". */
export function taxWording(priceMode, terms = null) {
  if (terms && terms.tax_rate == null) return 'tax not included';
  return `${priceMode === 'exVat' ? 'ex' : 'inc'} ${terms?.tax_label || 'VAT'}`;
}

export function formatListPrice(value, currency, { decimals = 0, missing = 'Price on request' } = {}) {
  if (value === null || value === undefined || value === '' || !currency || !Number.isFinite(Number(value))) return missing;
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(value));
}