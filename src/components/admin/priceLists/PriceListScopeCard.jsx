import React from 'react';
import { Switch } from '@/components/ui/switch';
import { CARD, SECONDARY, taxSummary } from './priceListStyles';

const stateOf = (list) => (list.in_use ? 'In use' : list.status === 'draft' ? 'Draft' : list.status === 'discarded' ? 'Discarded' : 'Not in use');
const day = (value) => (value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export default function PriceListScopeCard({ scope, aliases, labels, busy, run, onOpen }) {
  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">{scope.territory_label}</h2>
          <p className="text-sm text-[#625143]">{scope.distributor_name || 'Sound Proof'}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          {scope.pricing_enabled ? 'Dealers can see these prices' : 'Hidden from dealers'}
          <Switch checked={scope.pricing_enabled} disabled={busy || !scope.active_list_id}
            onCheckedChange={(enabled) => run('set_enabled', { scope_id: scope.id, revision: scope.revision, enabled })} />
        </label>
      </div>
      <ul className="mt-3 divide-y divide-[#E7E5E1]">
        {[...scope.lists].sort((a, b) => b.version - a.version).map((list) => (
          <li key={list.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
            <span><strong>Version {list.version}</strong> · {stateOf(list)} · {list.currency}, {taxSummary(list)} · {list.status === 'approved' ? `${list.price_count} prices, approved by ${list.approved_by_name} ${day(list.approved_at)}` : `${list.row_count} rows, imported ${day(list.created_date)}`}</span>
            {list.status !== 'discarded' && <button type="button" className={SECONDARY} disabled={busy} onClick={() => onOpen(list.id)}>{list.status === 'draft' ? 'Review' : 'View'}</button>}
          </li>
        ))}
      </ul>
      {aliases.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-[#625143]">{aliases.length} confirmed names</summary>
          <ul className="mt-2 divide-y divide-[#E7E5E1]">
            {aliases.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-1.5">
                <span>{a.alias} is {labels.get(a.sku) || a.sku}</span>
                <button type="button" className="text-xs font-semibold underline" disabled={busy} onClick={() => window.confirm(`Remove the match for ${a.alias}? Approved prices do not change.`) && run('retire_name', { alias_id: a.id })}>Remove</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}