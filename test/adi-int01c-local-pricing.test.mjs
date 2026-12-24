// ADI-INT-01C. Local-pricing requests, using disposable in-memory records and a mock notifier.
// No email is sent and no stored file is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkAttachment, cleanRequest, MAX_FILE_BYTES, TERRITORIES } from '../base44/shared/localPricing/requestRules.js';
import { createLocalPricing } from '../base44/shared/localPricing/requestService.js';
import { matches } from './fixtures/healthStore.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const bytes = (s) => new TextEncoder().encode(s);

function world({ notify = async () => 'sent', accounts = [{ id: 'A', name: 'Distributor A', territory: 'IN' }, { id: 'B', name: 'Distributor B', territory: 'UK/IE' }] } = {}) {
  const rows = new Map(); let n = 0; const sent = [];
  const requests = {
    filter: async (q, sort) => {
      const found = structuredClone([...rows.values()].filter((r) => matches(r, q)));
      return typeof sort === 'object' ? { items: found, has_more: false } : found;
    },
    create: async (d) => { n += 1; const row = { ...structuredClone(d), id: `r${n}`, created_date: `2026-01-01T00:00:${String(n).padStart(2, '0')}` }; rows.set(row.id, row); return structuredClone(row); },
    updateMany: async (q, { $set }) => { const hit = [...rows.values()].filter((r) => matches(r, q)); hit.forEach((r) => Object.assign(r, structuredClone($set))); return { updated: hit.length }; },
    delete: async (id) => rows.delete(id),
  };
  const pricing = createLocalPricing({
    requests, accounts: { filter: async (q) => accounts.filter((a) => matches(a, q)) },
    readFile: async () => bytes('%PDF-1.7 sample'), signFile: async (uri) => `https://signed.example/${uri}`,
    notify: async (row) => { sent.push(row.id); return notify(row); },
  });
  return { rows, sent, pricing, only: () => [...rows.values()][0] };
}
const USER = { id: 'u1', full_name: 'Priya', email: 'priya@example.com' };
const as = (id) => ({ allowed: true, isMasterAdmin: false, account: { id }, user: {} });
const FORM = { company_name: 'Distributor A', territory: 'IN', contact_name: 'Priya', email: 'priya@example.com', currency: 'INR', message: 'Please help.' };
const FILE = { file_uri: 'private/1', file_name: 'prices.pdf' };

test('the form starts with the sender\'s own details and the territory currency, which stays editable', async () => {
  const { pricing } = world();
  assert.deepEqual((await pricing.options(as('A'), USER)).prefill, { company_name: 'Distributor A', territory: 'IN', currency: 'INR', contact_name: 'Priya', email: 'priya@example.com' });
  assert.equal((await pricing.options(as('B'), USER)).prefill.territory, '', 'an unclear territory is left for the sender');
  assert.equal(cleanRequest({ ...FORM, currency: 'usd' }).currency, 'USD');
  assert.ok(TERRITORIES.every((t) => t.label !== t.code && Intl.supportedValuesOf('currency').includes(t.currency)));
  assert.equal(new Set(TERRITORIES.map((t) => t.code)).size, TERRITORIES.length);
});

test('a request is recorded with and without an attachment', async () => {
  const a = world();
  await a.pricing.submit(as('A'), USER, FORM);
  assert.deepEqual([a.only().attachment, a.only().status, a.only().notification_status], [null, 'received', 'sent']);
  const b = world();
  await b.pricing.submit(as('A'), USER, { ...FORM, attachment: FILE });
  assert.equal(b.only().attachment.file_uri, 'private/1');
  assert.equal((await b.pricing.attachment({ id: b.only().id })).url, 'https://signed.example/private/1');
  assert.equal(JSON.stringify(await b.pricing.list()).includes('private/1'), false, 'the list never carries the storage reference');
});

test('attachment type, content and size are checked', () => {
  assert.equal(checkAttachment('a.csv', bytes('Name,Price')), 'a.csv');
  assert.equal(checkAttachment('a.xlsx', new Uint8Array([0x50, 0x4b, 3, 4])), 'a.xlsx');
  for (const [name, data] of [['a.exe', bytes('MZ')], ['a.pdf', bytes('<html>')], ['a.xlsx', bytes('%PDF-')], ['a.csv', new Uint8Array([1, 0])], ['a.csv', bytes('%PDF-')], ['a.pdf', new Uint8Array()]]) {
    assert.throws(() => checkAttachment(name, data));
  }
  assert.throws(() => checkAttachment('a.csv', new Uint8Array(MAX_FILE_BYTES + 1).fill(65)), { status: 413 });
});

test('a sender cannot claim another account', async () => {
  const w = world();
  await w.pricing.submit(as('A'), USER, { ...FORM, company_name: 'Distributor B', account_id: 'B', account_name: 'Distributor B', status: 'completed', submitted_by_user_id: 'x' });
  assert.deepEqual([w.only().account_id, w.only().account_name, w.only().status, w.only().submitted_by_user_id], ['A', 'Distributor A', 'received', 'u1']);
  await assert.rejects(w.pricing.submit(as('missing'), USER, FORM), { status: 403 });
});

test('the same request is recorded and notified once, even when sent twice at the same moment', async () => {
  const w = world();
  await Promise.all([w.pricing.submit(as('A'), USER, FORM), w.pricing.submit(as('A'), USER, FORM)]);
  await w.pricing.submit(as('A'), USER, FORM);
  assert.deepEqual([w.rows.size, w.sent.length], [1, 1]);
  await w.pricing.submit(as('A'), USER, { ...FORM, message: 'A different question.' });
  assert.equal(w.rows.size, 2);
});

test('a failed notification never loses the request and can be sent again once', async () => {
  let outcome = async () => { throw new Error('mail down'); };
  const w = world({ notify: () => outcome() });
  assert.deepEqual(await w.pricing.submit(as('A'), USER, FORM), { ok: true });
  assert.equal(w.only().notification_status, 'failed');
  outcome = async () => 'sent';
  assert.equal((await w.pricing.notify_again({ id: w.only().id })).notification_status, 'sent');
  await w.pricing.notify_again({ id: w.only().id });
  assert.equal(w.sent.length, 2);
});

test('status moves between the three states, keeps its history and refuses a stale change', async () => {
  const w = world(); const admin = { id: 'admin', full_name: 'Paul' };
  await w.pricing.submit(as('A'), USER, FORM);
  const { id } = w.only();
  await w.pricing.set_status({ id, from: 'received', to: 'in_review' }, admin);
  await assert.rejects(w.pricing.set_status({ id, from: 'received', to: 'completed' }, admin), { status: 409 });
  const done = await w.pricing.set_status({ id, from: 'in_review', to: 'completed' }, admin);
  assert.deepEqual([done.status, done.status_history.length], ['completed', 2]);
  await assert.rejects(w.pricing.set_status({ id, from: 'completed', to: 'approved' }, admin), { status: 400 });
});

test('requests are administrator-only and cannot reach a product, price or credit', () => {
  const { rls } = JSON.parse(read('base44/entities/LocalPricingRequest.jsonc'));
  assert.deepEqual(rls.read, { user_condition: { role: 'admin' } });
  for (const op of ['create', 'update', 'delete']) assert.deepEqual(rls[op], { user_condition: { role: '__LOCAL_PRICING_SERVICE_ONLY__' } });
  const entry = read('base44/functions/localPricingRequest/entry.ts');
  // The alert settings are read through the full client. The service client alone reads as "alerts off".
  assert.match(entry, /readAlertConfig\(base44\)/);
  assert.match(entry, /isMasterAdmin !== true[\s\S]*?403[\s\S]*?pricing\[action\]/);
  assert.deepEqual([...new Set(entry.match(/entities\.\w+/g))].sort(), ['entities.Account', 'entities.LocalPricingRequest']);
  assert.doesNotMatch(read('base44/shared/localPricing/requestService.js'), /accounts\.(?!filter)\w+\(/);
});

test('the approved wording is exact', () => {
  const ui = read('src/components/localPricing/LocalPricingSection.jsx') + read('src/components/localPricing/LocalPricingForm.jsx');
  for (const words of ['>Local pricing<', 'Request local pricing for your territory.', '>Request local prices<', 'Send to Sound Proof', 'Your request has been sent to Sound Proof.', 'Sound Proof will contact you when your local price list is available.']) assert.ok(ui.includes(words), words);
  assert.doesNotMatch(ui, /Artcoustic|UploadPublicFile/);
});