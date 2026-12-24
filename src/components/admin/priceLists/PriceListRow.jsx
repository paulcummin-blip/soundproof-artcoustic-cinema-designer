import React from 'react';
import { formatListPrice } from '@/components/pricing/priceListInfo';
import { FIELD, ROW_STATE, SECONDARY } from './priceListStyles';

export default function PriceListRow({ row, currency, products, pick, onPick, onExclude, busy }) {
  const problem = !['ready', 'excluded', 'unmapped'].includes(row.state);
  return (
    <tr className={`border-t border-[#E7E5E1] text-sm ${row.state === 'excluded' ? 'opacity-50' : ''}`}>
      <td className="px-3 py-2 text-[#625143]">{row.row}</td>
      <td className="px-3 py-2 font-medium">{row.name || '—'}</td>
      <td className="px-3 py-2 text-right">{row.value != null ? formatListPrice(row.value, currency, { decimals: 2 }) : String(row.price || '—')}</td>
      <td className="px-3 py-2">
        {row.state === 'unmapped' ? (
          <>
            <select className={FIELD} aria-label={`Product for ${row.name}`} value={pick || ''} onChange={(e) => onPick(e.target.value)}>
              <option value="">Choose a product</option>
              {products.map((p) => <option key={p.sku} value={p.sku}>{p.label} ({p.sku})</option>)}
            </select>
            {row.exact_sku && row.exact_sku === pick && <span className="text-xs text-[#625143]">Exact name match, to be confirmed</span>}
          </>
        ) : row.label || '—'}
      </td>
      <td className={`px-3 py-2 ${problem ? 'text-red-800' : 'text-[#3E4349]'}`}>{ROW_STATE[row.state] || row.state}</td>
      <td className="px-3 py-2 text-right">
        <button type="button" className={SECONDARY} disabled={busy} onClick={onExclude}>{row.excluded ? 'Include' : 'Leave out'}</button>
      </td>
    </tr>
  );
}