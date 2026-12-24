// ADI-INT-01B. The pure rules of an international price list: what may be stated,
// how a price is read, and how a row is matched to the one global catalogue.
// Nothing here guesses. A row that cannot be read with certainty is refused by name.
import { normaliseTerritory } from '../international/territoryMeasurement.js';

export const PRICING_BASIS = 'retail';
export const TAX_TREATMENTS = ['exclusive', 'inclusive', 'not_added'];
export const TAX_LABELS = ['VAT', 'GST', 'Tax'];
export const MAX_ROWS = 1000;
const UK_CODES = new Set(['UK', 'GB', 'UK/IE']);

export class PriceListError extends Error {
  constructor(message, status = 400, code = 'INVALID') { super(message); this.status = status; this.code = code; }
}
const refuse = (message) => { throw new PriceListError(message); };

export function territoryLabel(code) {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(['en-GB'], { type: 'region', fallback: 'none' }).of(code === 'UK' ? 'GB' : code) || null;
  } catch { return null; }
}

function isCurrency(code) {
  if (!/^[A-Z]{3}$/.test(code) || (/^X/.test(code) && !['XAF', 'XOF', 'XPF', 'XCD'].includes(code))) return false;
  return Intl.supportedValuesOf('currency').includes(code);
}
const minorUnits = (currency) => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;

/** The stated terms of a list. Every one is explicit: none has a default. */
export function cleanTerms(input = {}) {
  const territory = normaliseTerritory(input.territory);
  if (!territory || !territoryLabel(territory)) refuse('Choose a valid territory.');
  if (UK_CODES.has(territory)) refuse('United Kingdom prices are managed in the Product Master.');
  const currency = String(input.currency || '').trim().toUpperCase();
  if (!isCurrency(currency)) refuse('Enter a valid three-letter currency code.');
  if (input.pricing_basis !== PRICING_BASIS) refuse('Only retail price lists can be used. Trade and cost prices are not accepted.');
  if (!TAX_TREATMENTS.includes(input.tax_treatment)) refuse('State whether the prices include tax.');
  if (input.tax_treatment === 'not_added') {
    return { territory, currency, pricing_basis: PRICING_BASIS, tax_treatment: 'not_added', tax_label: null, tax_rate_percent: null };
  }
  const rate = typeof input.tax_rate_percent === 'number' ? input.tax_rate_percent
    : /^\d{1,2}(\.\d{1,3})?$/.test(String(input.tax_rate_percent ?? '').trim()) ? Number(input.tax_rate_percent) : NaN;
  if (!(rate > 0 && rate <= 50)) refuse('Enter the tax rate as a percentage.');
  if (!TAX_LABELS.includes(input.tax_label)) refuse('Choose how the tax is named.');
  return { territory, currency, pricing_basis: PRICING_BASIS, tax_treatment: input.tax_treatment, tax_label: input.tax_label, tax_rate_percent: rate };
}

/** One price cell. Returns { price } or { problem }. */
export function parsePrice(raw, currency) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return { problem: 'missing_price' };
  let value;
  if (typeof raw === 'number') value = raw;
  else {
    const t = String(raw).replace(/[\u00a0\u202f]/g, ' ').trim();
    if (/^\d{1,3}[.,]\d{3}$/.test(t)) return { problem: 'ambiguous_price' };
    if (/^\d+$/.test(t)) value = Number(t);
    else if (/^\d+[.,]\d{1,2}$/.test(t)) value = Number(t.replace(',', '.'));
    else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(t) || /^\d{1,3}(,\d{3}){2,}$/.test(t) || /^\d{1,2}(,\d{2})+,\d{3}(\.\d{1,2})?$/.test(t)) value = Number(t.replace(/,/g, ''));
    else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t) || /^\d{1,3}(\.\d{3}){2,}$/.test(t)) value = Number(t.replace(/\./g, '').replace(',', '.'));
    else if (/^\d{1,3}( \d{3})+([.,]\d{1,2})?$/.test(t)) value = Number(t.replace(/ /g, '').replace(',', '.'));
    else return { problem: 'invalid_price' };
  }
  // Zero is never a price: an unpriced product must be left out, not given away.
  if (!Number.isFinite(value) || value <= 0 || value > 1e9) return { problem: 'invalid_price' };
  const factor = 10 ** minorUnits(currency);
  if (Math.abs(value * factor - Math.round(value * factor)) > 1e-6) return { problem: 'invalid_price' };
  return { price: Math.round(value * factor) / factor };
}

/** Case and spacing only. Punctuation is never removed, so "Q4-3" and "Q 4-3" stay two names. */
export const aliasKey = (name) => String(name ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

/** The products a list may price: live catalogue records, never legacy role aliases. */
export const priceableProducts = (products) => (products || []).filter((p) => p?.sku && p.trashed !== true && p.active !== false && !String(p.sku).split(':')[0].endsWith('_s'));

export function cleanRows(input) {
  if (!Array.isArray(input) || !input.length) refuse('The file has no price rows.');
  if (input.length > MAX_ROWS) refuse(`A price list can hold up to ${MAX_ROWS} rows.`);
  return input.map((r, i) => ({
    row: Number.isInteger(r?.row) && r.row > 0 ? r.row : i + 1,
    name: String(r?.name ?? '').trim().slice(0, 200),
    price: typeof r?.price === 'number' ? r.price : String(r?.price ?? '').trim().slice(0, 40),
    currency: String(r?.currency ?? '').trim().toUpperCase().slice(0, 10),
    excluded: false,
  }));
}

/**
 * Match every row using reviewed mappings only. `exact_sku` tells the reviewer that a
 * name equals one catalogue name; it still has to be confirmed before it is used.
 */
export function reconcile({ rows, currency, aliases, products }) {
  const catalogue = priceableProducts(products);
  const bySku = new Map(catalogue.map((p) => [p.sku, p]));
  const mapped = new Map();
  for (const a of aliases || []) {
    if (a.status !== 'approved') continue;
    if (!mapped.has(a.alias_key)) mapped.set(a.alias_key, new Set());
    mapped.get(a.alias_key).add(a.sku);
  }
  const live = rows.filter((r) => !r.excluded);
  const nameCount = new Map();
  for (const r of live) nameCount.set(aliasKey(r.name), (nameCount.get(aliasKey(r.name)) || 0) + 1);
  const out = rows.map((r) => {
    const key = aliasKey(r.name);
    if (r.excluded) return { ...r, state: 'excluded' };
    if (!key) return { ...r, state: 'missing_name' };
    const { price, problem } = parsePrice(r.price, currency);
    if (r.currency && r.currency !== currency) return { ...r, state: 'currency_conflict' };
    if (problem) return { ...r, state: problem };
    if (nameCount.get(key) > 1) return { ...r, state: 'duplicate' };
    const targets = [...(mapped.get(key) || [])];
    if (targets.length > 1) return { ...r, state: 'mapping_conflict' };
    if (!targets.length) {
      const exact = catalogue.filter((p) => aliasKey(p.sku) === key || aliasKey(p.label) === key);
      return { ...r, state: 'unmapped', value: price, exact_sku: exact.length === 1 ? exact[0].sku : null };
    }
    if (!bySku.has(targets[0])) return { ...r, state: 'not_in_catalogue', sku: targets[0] };
    return { ...r, state: 'ready', value: price, sku: targets[0], label: bySku.get(targets[0]).label };
  });
  const skuCount = new Map();
  for (const r of out) if (r.state === 'ready') skuCount.set(r.sku, (skuCount.get(r.sku) || 0) + 1);
  for (const r of out) if (r.state === 'ready' && skuCount.get(r.sku) > 1) r.state = 'same_product';
  const entries = out.filter((r) => r.state === 'ready').map((r) => ({ sku: r.sku, price: r.value })).sort((a, b) => (a.sku < b.sku ? -1 : 1));
  const unresolved = out.filter((r) => !['ready', 'excluded'].includes(r.state)).length;
  const covered = new Set(entries.map((e) => e.sku));
  return { rows: out, entries, unresolved, unpriced: catalogue.filter((p) => !covered.has(p.sku)).map((p) => ({ sku: p.sku, label: p.label })) };
}

export async function digestOf(terms, entries) {
  const text = JSON.stringify([terms.territory, terms.currency, terms.pricing_basis, terms.tax_treatment, terms.tax_label ?? null, terms.tax_rate_percent ?? null,
    [...entries].sort((a, b) => (a.sku < b.sku ? -1 : 1)).map((e) => [e.sku, e.price])]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}