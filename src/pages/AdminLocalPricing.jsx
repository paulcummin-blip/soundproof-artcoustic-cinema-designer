import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { callLocalPricing } from '@/components/localPricing/localPricingClient';
import LocalPricingRequestCard, { STATUS_LABELS } from '@/components/localPricing/LocalPricingRequestCard';

export default function AdminLocalPricing() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState({ items: [], next_cursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const load = useCallback(async (cursor = null) => {
    const request = ++latest.current;
    setLoading(true); setError('');
    try {
      const next = await callLocalPricing('list', { status, cursor });
      if (request !== latest.current) return;
      setPage((held) => ({ ...next, items: cursor ? [...held.items, ...next.items] : next.items }));
    } catch (e) { if (request === latest.current) setError(e.message); }
    if (request === latest.current) setLoading(false);
  }, [status]);
  useEffect(() => { setPage({ items: [], next_cursor: null }); load(); }, [load]);

  // A changed request stays in view until the list is next loaded. Null means it must be read again.
  const changed = (row) => (row ? setPage((held) => ({ ...held, items: held.items.map((r) => (r.id === row.id ? row : r)) })) : load());

  return (
    <div className="min-h-screen bg-[rgb(248,248,247)] p-4 text-[#1B1A1A] sm:p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="m-0 text-2xl font-bold">Local Pricing Requests</h1>
            <p className="mt-1 text-sm text-[#3E4349]">Requests are information only. They change no product or price.</p>
          </div>
          <select aria-label="Show requests" className="min-h-11 rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All requests</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {error && <p role="alert" className="text-sm text-red-800">{error} <button type="button" className="min-h-11 font-semibold underline" onClick={() => load()}>Reload</button></p>}
        {page.items.map((request) => <LocalPricingRequestCard key={request.id} request={request} onChanged={changed} />)}
        {loading && <Loader2 className="h-6 w-6 animate-spin text-[#213428]" aria-label="Loading" />}
        {!loading && !error && page.items.length === 0 && <p className="rounded-xl border border-[#DCDBD6] bg-white p-5 text-sm text-[#625143]">No requests to show.</p>}
        {!loading && page.next_cursor && <button type="button" className="min-h-11 rounded-lg border border-[#DCDBD6] bg-white px-4 text-sm font-semibold" onClick={() => load(page.next_cursor)}>Load more</button>}
      </div>
    </div>
  );
}