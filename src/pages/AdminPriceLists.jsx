import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { PRODUCT_MASTER_QUERY_KEY } from '@/components/products/useProductMaster';
import PriceListImport from '@/components/admin/priceLists/PriceListImport';
import PriceListReview from '@/components/admin/priceLists/PriceListReview';
import PriceListScopeCard from '@/components/admin/priceLists/PriceListScopeCard';

const call = async (action, input = {}) => (await base44.functions.invoke('managePriceLists', { action, ...input })).data;
const messageOf = (e) => e?.response?.data?.error || 'The price lists could not be reached. Try again.';

export default function AdminPriceLists() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const queryClient = useQueryClient();
  const labels = useMemo(() => new Map((data?.products || []).map((p) => [p.sku, p.label])), [data]);

  const run = useCallback(async (action, input) => {
    setBusy(true); setError('');
    try {
      const result = action === 'overview' ? null : await call(action, input);
      // Actions on one version answer with that version; discarding closes it.
      if (result?.id) setOpen(result);
      else if (action === 'discard') setOpen(null);
      else if (action === 'retire_name') setOpen(null);
      setData(await call('overview'));
      if (action === 'approve' || action === 'set_enabled') queryClient.invalidateQueries({ queryKey: PRODUCT_MASTER_QUERY_KEY });
    } catch (e) { setError(messageOf(e)); }
    setBusy(false);
  }, [queryClient]);

  useEffect(() => { run('overview'); }, [run]);

  return (
    <div className="min-h-screen bg-[rgb(248,248,247)] p-6 text-[#1B1A1A]">
      <div className="mx-auto max-w-6xl space-y-5">
        <div>
          <h1 className="m-0 text-2xl font-bold">International Price Lists</h1>
          <p className="mt-1 text-sm text-[#3E4349]">Retail prices by territory. United Kingdom prices stay in the Product Master.</p>
        </div>
        {error && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}<button type="button" className="font-semibold underline" onClick={() => (open ? run('review', { list_id: open.id }) : run('overview'))}>Reload</button>
          </div>
        )}
        {!data && busy && <Loader2 className="h-6 w-6 animate-spin text-[#213428]" />}
        {data && (open
          ? <PriceListReview key={open.id} list={open} products={data.products} busy={busy} run={run} onClose={() => setOpen(null)} />
          : (
            <>
              <PriceListImport distributors={data.distributors} busy={busy} onImport={(input) => run('create_draft', input)} />
              {data.scopes.map((scope) => (
                <PriceListScopeCard key={scope.id} scope={scope} labels={labels} busy={busy} run={run}
                  aliases={data.aliases.filter((a) => a.owner_key === scope.owner_key)} onOpen={(id) => run('review', { list_id: id })} />
              ))}
            </>
          ))}
      </div>
    </div>
  );
}