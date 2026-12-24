// ADI-INT-01B. International price lists, exercised against disposable in-memory records.
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanTerms, parsePrice, reconcile } from '../base44/shared/pricing/priceListPolicy.js';
import { createPriceListAdmin } from '../base44/shared/pricing/priceListAdmin.js';
import { applyPriceAuthority, pricingTerritory, resolvePriceAuthority, UK_PRICE_LIST } from '../base44/shared/pricing/priceAuthority.js';
import { matches } from './fixtures/healthStore.mjs';

register('./_alias-loader.mjs', import.meta.url);
const { computeCommercialPriceBreakdown } = await import('../src/components/pricing/commercialPriceBreakdown.js');
const { buildProductPriceIndex } = await import('../src/components/products/productPriceIndex.js');
const { internationalTerms, isUkPricedAccount, presentedPriceList, taxWording } = await import('../src/components/pricing/priceListInfo.js');
const { resolveVerifiedRetailIncVat } = await import('../src/lib/commercial/commercialDashboard/verifiedValue.js');

let ids = 0;
function table(seed = []) {
  const rows = new Map(seed.map((r) => [r.id, r]));
  const create = async (d) => { const row = { ...structuredClone(d), id: `r${++ids}` }; rows.set(row.id, row); return structuredClone(row); };
  return {
    rows, create,
    filter: async (q) => structuredClone([...rows.values()].filter((r) => matches(r, q))),
    list: async () => structuredClone([...rows.values()]),
    bulkCreate: async (all) => Promise.all(all.map(create)),
    updateMany: async (q, { $set }) => {
      const hit = [...rows.values()].filter((r) => matches(r, q));
      hit.forEach((r) => Object.assign(r, structuredClone($set)));
      return { updated: hit.length };
    },
  };
}

const PRODUCTS = [
  { id: 'p1', sku: 'q4-3', label: 'Q4-3', category: 'Loudspeaker', active: true, price_ex_vat: 1500 },
  { id: 'p2', sku: 'q6-3', label: 'Q6-3', category: 'Loudspeaker', active: true, price_ex_vat: 1700 },
  { id: 'p3', sku: 'q4-3_s', label: 'Q4-3 (Surround)', category: 'Loudspeaker', active: false, price_ex_vat: 1500 },
];
const world = () => ({
  ProductPrice: table(structuredClone(PRODUCTS)), PriceList: table(), PriceListScope: table(), PriceListAlias: table(), Project: table([{ id: 'pr1', account_id: 'dealerA' }]),
  Account: table([
    { id: 'distA', name: 'Distributor A', account_type: 'distributor', territory: 'IN', status: 'active' },
    { id: 'distB', name: 'Distributor B', account_type: 'distributor', territory: 'IN', status: 'active' },
    { id: 'dealerA', account_type: 'dealer', parent_account_id: 'distA', territory: 'IN' },
    { id: 'dealerB', account_type: 'dealer', parent_account_id: 'distB', territory: 'IN' },
    { id: 'direct', account_type: 'dealer', territory: 'IN' },
    { id: 'uk', account_type: 'dealer', dealer_group: 'PREMIUM_PARTNER' },
  ]),
});
const TERMS = { territory: 'IN', currency: 'INR', pricing_basis: 'retail', tax_treatment: 'exclusive', tax_label: 'GST', tax_rate_percent: 18 };
const ROWS = [{ row: 2, name: 'Quad Four', price: '1,50,000' }, { row: 3, name: 'Q6-3', price: 170000 }];
const as = (id) => ({ account: { id }, user: {} });
const adminOf = (entities) => createPriceListAdmin({ entities, actor: { id: 'admin', full_name: 'Paul' } });

async function reviewed(admin, terms = TERMS, rows = ROWS, distributor = 'distA') {
  const d = await admin.create_draft({ terms, distributor_account_id: distributor, rows, source_name: 'list.csv' });
  return admin.map_names({ list_id: d.id, mappings: [{ name: 'Quad Four', sku: 'q4-3' }, { name: 'Q6-3', sku: 'q6-3' }] });
}
const approval = (l) => ({ list_id: l.id, revision: l.revision, review_digest: l.review_digest, scope_revision: l.scope_revision });

test('terms are explicit: UK, trade prices, unknown currency and unstated tax are refused', () => {
  assert.equal(cleanTerms(TERMS).tax_rate_percent, 18);
  for (const bad of [{ territory: 'UK' }, { territory: 'GB' }, { pricing_basis: 'trade' }, { currency: 'ABC' }, { tax_treatment: undefined }, { tax_rate_percent: '' }, { tax_label: '' }]) {
    assert.throws(() => cleanTerms({ ...TERMS, ...bad }));
  }
});

test('prices are read with certainty or refused', () => {
  assert.equal(parsePrice('1,50,000', 'INR').price, 150000);
  assert.equal(parsePrice('1.234,50', 'EUR').price, 1234.5);
  assert.equal(parsePrice('1.234', 'EUR').problem, 'ambiguous_price');
  assert.equal(parsePrice('1,234', 'EUR').problem, 'ambiguous_price');
  assert.equal(parsePrice('', 'EUR').problem, 'missing_price');
  for (const bad of [0, -1, '£100', 'POA', 10.123]) assert.equal(parsePrice(bad, 'EUR').problem, 'invalid_price');
});

test('names are never matched without review, and duplicates or other currencies block', () => {
  const run = (rows, aliases = []) => reconcile({ rows: rows.map((r) => ({ currency: '', excluded: false, ...r })), currency: 'INR', aliases, products: PRODUCTS });
  const exact = run([{ name: 'q4-3', price: 5 }]);
  assert.equal(exact.rows[0].state, 'unmapped');
  assert.equal(exact.rows[0].exact_sku, 'q4-3');
  assert.equal(run([{ name: 'Q4 3', price: 5 }]).rows[0].exact_sku, null);
  assert.equal(run([{ name: 'a', price: 5 }, { name: 'A ', price: 6 }]).unresolved, 2);
  assert.equal(run([{ name: 'a', price: 5, currency: 'GBP' }]).rows[0].state, 'currency_conflict');
});

test('an approved list stays hidden until switched on, then reaches only its own dealers', async () => {
  const E = world(); const admin = adminOf(E);
  const live = await admin.approve(approval(await reviewed(admin)));
  assert.equal(live.in_use, true);
  assert.equal((await resolvePriceAuthority({ entities: E, access: as('dealerA') })).priceList.available, false);
  const scope = (await admin.overview()).scopes[0];
  await admin.set_enabled({ scope_id: scope.id, revision: scope.revision, enabled: true });

  const a = await resolvePriceAuthority({ entities: E, access: as('dealerA') });
  assert.deepEqual([a.priceList.currency, a.priceList.tax_rate, a.prices.get('q4-3')], ['INR', 0.18, 150000]);
  for (const other of ['dealerB', 'distB', 'direct', 'missing']) {
    const r = await resolvePriceAuthority({ entities: E, access: as(other), projectId: 'pr1' });
    assert.equal(r.priceList.available, false);
    assert.ok(applyPriceAuthority(PRODUCTS, r).every((p) => p.price_ex_vat === null), 'no UK price falls through');
  }
  const master = await resolvePriceAuthority({ entities: E, access: { isMasterAdmin: true }, projectId: 'pr1' });
  assert.equal(master.priceList.currency, 'INR');
  // Prices altered after approval are not served.
  E.PriceList.rows.get(live.id).entries[0].price = 1;
  assert.equal((await resolvePriceAuthority({ entities: E, access: as('dealerA') })).priceList.available, false);
});

test('the UK keeps the Product Master prices untouched', async () => {
  const uk = await resolvePriceAuthority({ entities: world(), access: as('uk') });
  assert.equal(uk.priceList, UK_PRICE_LIST);
  assert.equal(applyPriceAuthority(PRODUCTS, uk), PRODUCTS);
  assert.deepEqual(pricingTerritory({ account_type: 'distributor' }), { uk: false, territory: null });
  assert.equal(isUkPricedAccount({ account_type: 'dealer' }), true);
  assert.equal(isUkPricedAccount({ territory: 'IN' }), false);
  assert.equal(presentedPriceList(null, 'IN').available, false);
});

test('approval is of exactly what was reviewed, and only one of two approvals wins', async () => {
  const E = world(); const admin = adminOf(E);
  const one = await reviewed(admin);
  const two = await reviewed(admin, TERMS, [{ name: 'Quad Four', price: 160000 }, { name: 'Q6-3', price: 180000 }]);
  await assert.rejects(admin.approve({ ...approval(one), review_digest: 'other' }), { code: 'STALE' });
  const results = await Promise.allSettled([admin.approve(approval(one)), admin.approve(approval(two))]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  const scope = [...E.PriceListScope.rows.values()][0];
  assert.equal(scope.history.length, 1);
  // An approved version cannot be edited, and a used one cannot be put back.
  const used = await admin.review({ list_id: scope.active_list_id });
  await assert.rejects(admin.set_row({ list_id: used.id, revision: used.revision, index: 0, excluded: true }), { code: 'IMMUTABLE' });
  await assert.rejects(admin.approve({ list_id: used.id, revision: used.revision, review_digest: used.approved_digest, scope_revision: used.scope_revision }), { code: 'IMMUTABLE' });
});

test('unresolved rows block approval and a different mapping is never overwritten', async () => {
  const admin = adminOf(world());
  const d = await admin.create_draft({ terms: TERMS, distributor_account_id: 'distA', rows: ROWS });
  await assert.rejects(admin.approve(approval(d)), { code: 'UNRESOLVED' });
  await admin.map_names({ list_id: d.id, mappings: [{ name: 'Quad Four', sku: 'q4-3' }] });
  await assert.rejects(admin.map_names({ list_id: d.id, mappings: [{ name: 'quad four', sku: 'q6-3' }] }), { code: 'MAPPING_CONFLICT' });
});

test('an international design is priced in its own currency and tax, UK arithmetic is unchanged', () => {
  const price = (records, extra) => computeCommercialPriceBreakdown({
    placedSpeakers: [{ role: 'FL', model: 'q4-3' }, { role: 'SL', model: 'q4-3_s' }], priceListAvailable: true, ...buildProductPriceIndex(records), ...extra,
  });
  const uk = price(PRODUCTS, { currency: 'GBP' });
  assert.equal(uk.finalTotal, 3600);
  assert.equal('internationalPricing' in uk, false);
  const list = { available: true, list_id: 'l', version: 1, tax_treatment: 'exclusive', tax_label: 'GST', tax_rate: 0.18 };
  const records = applyPriceAuthority(PRODUCTS, { priceList: list, prices: new Map([['q4-3', 1000]]) });
  assert.equal(Math.round(price(records, { currency: 'INR', internationalPricing: internationalTerms(list) }).finalTotal), 2360);
  const noTax = price(records, { internationalPricing: { ...internationalTerms(list), tax_rate: null } });
  assert.deepEqual([noTax.finalTotal, noTax.finalTotalIncVat, noTax.priceMode], [2000, null, 'exVat']);
  const none = price(applyPriceAuthority(PRODUCTS, { priceList: list, prices: new Map() }), { internationalPricing: internationalTerms(list) });
  assert.equal(none.finalTotal, null);
  assert.equal(taxWording('incVat', list), 'inc GST');
  assert.equal(taxWording('exVat'), 'ex VAT');
});

test('another currency never enters the GBP dashboard total', () => {
  const of = (currency) => resolveVerifiedRetailIncVat([{ engineering_snapshot: { pricing: { system_total: 10, price_mode: 'incVat', currency } } }]);
  assert.equal(of('GBP').value, 10);
  assert.equal(of('INR').value, null);
});

test('price records are closed to dealers and administration is master administrator only', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  for (const name of ['ProductPrice', 'PriceList', 'PriceListScope', 'PriceListAlias']) {
    assert.deepEqual(JSON.parse(read(`base44/entities/${name}.jsonc`)).rls.read, { user_condition: { role: 'admin' } });
  }
  assert.match(read('base44/functions/managePriceLists/entry.ts'), /isMasterAdmin !== true[\s\S]*?403/);
});