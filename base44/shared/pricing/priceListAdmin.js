// ADI-INT-01B. Price-list administration for the master administrator: import, reviewed
// mapping, approval and controlled replacement. Entities are passed in so the whole
// journey can be exercised against disposable records.
//
// One record per scope (PriceListScope) names the list in use. Approval moves that single
// pointer with one conditional write, so two approvals can never both win and a dealer
// never sees half a change. Approved lists are never edited or deleted.
import { aliasKey, cleanRows, cleanTerms, digestOf, priceableProducts, PriceListError, reconcile, territoryLabel } from './priceListPolicy.js';
import { ownerKeyFor, scopeKeyFor } from './priceAuthority.js';

const stale = (message) => { throw new PriceListError(message, 409, 'STALE'); };
const text = (v, max) => String(v ?? '').trim().slice(0, max);

export function createPriceListAdmin({ entities: E, actor, now = () => new Date().toISOString() }) {
  const by = { id: actor.id, name: actor.full_name || actor.email || 'Administrator' };

  async function get(name, id, label) {
    const rows = id ? await E[name].filter({ id: String(id) }, '-created_date', 1) : [];
    if (!rows[0]) throw new PriceListError(`${label} not found.`, 404, 'NOT_FOUND');
    return rows[0];
  }
  /** A conditional write that must change exactly one record. */
  async function claim(name, query, set, message) {
    const result = await E[name].updateMany(query, { $set: set });
    if (result?.updated !== 1) stale(message);
  }
  const catalogue = () => E.ProductPrice.filter({ trashed: { $ne: true } }, 'selector_order', 500);
  const aliasesFor = (ownerKey) => E.PriceListAlias.filter({ owner_key: ownerKey }, '-created_date', 1000);

  async function scopeFor(distributorId, territory) {
    let distributor = null;
    if (distributorId) {
      distributor = await get('Account', distributorId, 'Distributor');
      if (distributor.account_type !== 'distributor') throw new PriceListError('That account is not a distributor.');
    }
    const scope_key = scopeKeyFor(distributor?.id, territory);
    const find = () => E.PriceListScope.filter({ scope_key }, 'created_date', 5);
    let rows = await find();
    if (!rows.length) {
      await E.PriceListScope.create({ scope_key, owner_key: ownerKeyFor(distributor?.id), distributor_account_id: distributor?.id || null,
        distributor_name: distributor?.name || null, territory, pricing_enabled: false, active_list_id: null, active_digest: null, revision: 0, next_version: 1, history: [] });
      rows = await find();
    }
    if (rows.length !== 1) throw new PriceListError('This territory was set up twice at the same moment. No price list was created.', 409, 'DUPLICATE_SCOPE');
    return rows[0];
  }

  async function review(list) {
    const [scope, aliases, products] = await Promise.all([get('PriceListScope', list.scope_id, 'Territory'), aliasesFor(list.owner_key), catalogue()]);
    const base = { ...list, territory_label: territoryLabel(list.territory), distributor_name: scope.distributor_name,
      scope_revision: scope.revision, in_use: scope.active_list_id === list.id,
      never_used: !(scope.history || []).some((h) => h.list_id === list.id) };
    if (list.status !== 'draft') return base;
    const result = reconcile({ rows: list.rows, currency: list.currency, aliases, products });
    return { ...base, ...result, review_digest: await digestOf(list, result.entries) };
  }

  async function draft(id, revision) {
    const list = await get('PriceList', id, 'Price list');
    if (list.status !== 'draft') throw new PriceListError('An approved price list cannot be changed. Import a new version instead.', 409, 'IMMUTABLE');
    if (list.revision !== revision) stale('This price list has changed since you opened it. Review it again.');
    return list;
  }

  return {
    async overview() {
      const [scopes, lists, aliases, products, distributors] = await Promise.all([
        E.PriceListScope.list('-created_date', 200),
        E.PriceList.list('-created_date', 200),
        E.PriceListAlias.list('-created_date', 1000),
        catalogue(),
        E.Account.filter({ account_type: 'distributor' }, 'name', 200),
      ]);
      return {
        scopes: scopes.map((s) => ({ ...s, territory_label: territoryLabel(s.territory),
          lists: lists.filter((l) => l.scope_id === s.id).map(({ rows, entries, ...l }) => ({ ...l, row_count: rows?.length || 0, price_count: entries?.length || 0, in_use: s.active_list_id === l.id })) })),
        aliases: aliases.filter((a) => a.status === 'approved'),
        products: priceableProducts(products).map(({ sku, label }) => ({ sku, label })),
        distributors: distributors.map(({ id, name, territory }) => ({ id, name, territory: territory || null })),
      };
    },

    async create_draft({ terms, distributor_account_id, rows, source_name }) {
      const clean = cleanTerms(terms);
      const cleaned = cleanRows(rows);
      const scope = await scopeFor(distributor_account_id || null, clean.territory);
      await claim('PriceListScope', { id: scope.id, next_version: scope.next_version }, { next_version: scope.next_version + 1 }, 'Another price list was imported at the same moment. Try again.');
      const created = await E.PriceList.create({ scope_id: scope.id, scope_key: scope.scope_key, owner_key: scope.owner_key, version: scope.next_version, ...clean,
        source_name: text(source_name, 160) || null, rows: cleaned, entries: [], status: 'draft', revision: 1, imported_by_id: by.id, imported_by_name: by.name });
      return review(created);
    },

    async review({ list_id }) { return review(await get('PriceList', list_id, 'Price list')); },

    async set_row({ list_id, revision, index, excluded }) {
      const list = await draft(list_id, revision);
      if (!Number.isInteger(index) || !list.rows[index]) throw new PriceListError('That row does not exist.');
      const rows = list.rows.map((r, i) => (i === index ? { ...r, excluded: excluded === true } : r));
      await claim('PriceList', { id: list.id, status: 'draft', revision }, { rows, revision: revision + 1 }, 'This price list has changed since you opened it. Review it again.');
      return review(await get('PriceList', list.id, 'Price list'));
    },

    /** Record reviewed mappings. An existing different mapping is never overwritten: it must be removed first. */
    async map_names({ list_id, mappings }) {
      const list = await get('PriceList', list_id, 'Price list');
      if (list.status !== 'draft') throw new PriceListError('Names are mapped while a price list is being reviewed.');
      if (!Array.isArray(mappings) || !mappings.length || mappings.length > 1000) throw new PriceListError('Choose a product for each name.');
      const [existing, products] = await Promise.all([aliasesFor(list.owner_key), catalogue()]);
      const allowed = new Set(priceableProducts(products).map((p) => p.sku));
      const names = new Map(list.rows.map((r) => [aliasKey(r.name), r.name]));
      const add = new Map();
      for (const m of mappings) {
        const key = aliasKey(m?.name);
        if (!key || !names.has(key)) throw new PriceListError('That name is not in this price list.');
        if (!allowed.has(m.sku)) throw new PriceListError(`Choose a current product for ${names.get(key)}.`);
        const current = existing.filter((a) => a.status === 'approved' && a.alias_key === key);
        if (current.some((a) => a.sku !== m.sku) || (add.has(key) && add.get(key).sku !== m.sku)) {
          throw new PriceListError(`${names.get(key)} is already mapped to another product. Remove that mapping first.`, 409, 'MAPPING_CONFLICT');
        }
        if (!current.length) add.set(key, { owner_key: list.owner_key, alias: names.get(key), alias_key: key, sku: m.sku, status: 'approved', approved_by_id: by.id, approved_by_name: by.name, approved_at: now() });
      }
      if (add.size) await E.PriceListAlias.bulkCreate([...add.values()]);
      return review(list);
    },

    async retire_name({ alias_id }) {
      const alias = await get('PriceListAlias', alias_id, 'Mapping');
      await claim('PriceListAlias', { id: alias.id, status: 'approved' }, { status: 'retired', retired_by_name: by.name, retired_at: now() }, 'That mapping has already been removed.');
      return { ok: true };
    },

    async discard({ list_id, revision }) {
      const list = await draft(list_id, revision);
      await claim('PriceList', { id: list.id, status: 'draft', revision }, { status: 'discarded', discarded_by_name: by.name, discarded_at: now() }, 'This price list has changed since you opened it.');
      return { ok: true };
    },

    /**
     * Approve exactly what was reviewed and put it in use. The approval is refused if the
     * rows, the mappings, the catalogue or the list being replaced changed after the review.
     */
    async approve({ list_id, revision, review_digest, scope_revision }) {
      const list = await get('PriceList', list_id, 'Price list');
      const scope = await get('PriceListScope', list.scope_id, 'Territory');
      if (scope.revision !== scope_revision) stale('The price list in use has changed since you reviewed this one. Review it again.');
      const at = now();
      let digest = list.approved_digest;
      if (list.status === 'draft') {
        const current = await review(await draft(list_id, revision));
        if (current.unresolved) throw new PriceListError('Every row must be matched or left out before approval.', 409, 'UNRESOLVED');
        if (!current.entries.length) throw new PriceListError('This price list has no prices.', 409, 'EMPTY');
        if (current.review_digest !== review_digest) stale('The prices or mappings have changed since you reviewed them. Review them again.');
        digest = current.review_digest;
        await claim('PriceList', { id: list.id, status: 'draft', revision }, { status: 'approved', entries: current.entries, approved_digest: digest, approved_by_id: by.id, approved_by_name: by.name, approved_at: at }, 'This price list has changed since you opened it. Review it again.');
      } else if (list.status !== 'approved' || (scope.history || []).some((h) => h.list_id === list.id)) {
        // Only an approval interrupted before it took effect may be completed here.
        throw new PriceListError('That version has already been used. Import it again as a new version.', 409, 'IMMUTABLE');
      } else if (digest !== review_digest) stale('This price list is not the one you reviewed.');
      await claim('PriceListScope', { id: scope.id, revision: scope_revision },
        { active_list_id: list.id, active_digest: digest, revision: scope_revision + 1,
          history: [...(scope.history || []), { list_id: list.id, version: list.version, digest, replaced_list_id: scope.active_list_id || null, by_id: by.id, by_name: by.name, at }] },
        'Another price list was put in use first. This version is approved but not in use.');
      return review(await get('PriceList', list.id, 'Price list'));
    },

    /** Dealers see nothing until this is switched on, whatever has been approved. */
    async set_enabled({ scope_id, revision, enabled }) {
      const scope = await get('PriceListScope', scope_id, 'Territory');
      if (enabled === true && !scope.active_list_id) throw new PriceListError('Approve a price list first.');
      await claim('PriceListScope', { id: scope.id, revision }, { pricing_enabled: enabled === true, revision: revision + 1, enabled_changed_by_name: by.name, enabled_changed_at: now() }, 'This territory has changed since you opened it. Reload and try again.');
      return { ok: true };
    },
  };
}

export const PRICE_LIST_ACTIONS = ['overview', 'create_draft', 'review', 'set_row', 'map_names', 'retire_name', 'discard', 'approve', 'set_enabled'];