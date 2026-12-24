import React, { useEffect, useState } from 'react';
import { formatListPrice } from '@/components/pricing/priceListInfo';
import PriceListRow from './PriceListRow';
import { CARD, PRIMARY, SECONDARY, taxSummary } from './priceListStyles';

/** One version. A draft is matched and approved here; an approved version is read-only. */
export default function PriceListReview({ list, products, busy, run, onClose }) {
  const [picks, setPicks] = useState({});
  useEffect(() => {
    setPicks((held) => Object.fromEntries((list.status === 'draft' ? list.rows : []).filter((r) => r.state === 'unmapped')
      .map((r) => [r.name, held[r.name] || r.exact_sku || '']).filter(([, sku]) => sku)));
  }, [list]);

  const draft = list.status === 'draft';
  const labels = new Map(products.map((p) => [p.sku, p.label]));
  const chosen = Object.entries(picks).map(([name, sku]) => ({ name, sku }));
  const approve = () => {
    if (!window.confirm(`Put ${list.entries.length} prices for ${list.territory_label} in use?`)) return;
    run('approve', { list_id: list.id, revision: list.revision, review_digest: draft ? list.review_digest : list.approved_digest, scope_revision: list.scope_revision });
  };

  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">{list.territory_label}, version {list.version}</h2>
          <p className="mt-1 text-sm text-[#625143]">
            {list.distributor_name || 'Sound Proof'} · {list.currency} retail, {taxSummary(list)}{list.source_name ? ` · ${list.source_name}` : ''}
          </p>
        </div>
        <button type="button" className={SECONDARY} onClick={onClose}>Close</button>
      </div>
      <div className="mt-4 overflow-x-auto rounded-lg border border-[#E7E5E1]">
        <table className="w-full min-w-[760px] text-left">
          <thead className="bg-[#F8F8F7] text-xs text-[#625143]">
            <tr>{(draft ? ['Row', 'Name in file', 'Price', 'Product', 'Result', ''] : ['Product', 'SKU', 'Price']).map((h, i) => <th key={i} className={`px-3 py-2 ${h === 'Price' ? 'text-right' : ''}`}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {draft ? list.rows.map((row, index) => (
              <PriceListRow key={`${row.row}-${index}`} row={row} currency={list.currency} products={products} busy={busy} pick={picks[row.name]}
                onPick={(sku) => setPicks((p) => ({ ...p, [row.name]: sku }))}
                onExclude={() => run('set_row', { list_id: list.id, revision: list.revision, index, excluded: !row.excluded })} />
            )) : list.entries.map((e) => (
              <tr key={e.sku} className="border-t border-[#E7E5E1] text-sm">
                <td className="px-3 py-2 font-medium">{labels.get(e.sku) || e.sku}</td><td className="px-3 py-2">{e.sku}</td>
                <td className="px-3 py-2 text-right">{formatListPrice(e.price, list.currency, { decimals: 2 })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {draft && list.unpriced.length > 0 && (
        <details className="mt-3 text-sm text-[#3E4349]">
          <summary className="cursor-pointer">{list.unpriced.length} products have no price in this list and will show Price on request</summary>
          <p className="mt-2 text-xs">{list.unpriced.map((p) => p.label).join(', ')}</p>
        </details>
      )}
      {(draft || (list.status === 'approved' && list.never_used)) && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {draft && <button type="button" className={SECONDARY} disabled={busy || !chosen.some((m) => m.sku)} onClick={() => run('map_names', { list_id: list.id, mappings: chosen.filter((m) => m.sku) })}>Confirm chosen products</button>}
          <button type="button" className={PRIMARY} disabled={busy || (draft && (list.unresolved > 0 || !list.entries.length))} onClick={approve}>Approve and put in use</button>
          {draft && <button type="button" className={SECONDARY} disabled={busy} onClick={() => window.confirm('Discard this draft?') && run('discard', { list_id: list.id, revision: list.revision })}>Discard draft</button>}
          {draft && list.unresolved > 0 && <span className="text-sm text-[#625143]">{list.unresolved} rows need attention</span>}
        </div>
      )}
    </section>
  );
}