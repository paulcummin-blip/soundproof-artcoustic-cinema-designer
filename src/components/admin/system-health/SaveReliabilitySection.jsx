import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

const outcomes = {
  confirmed: 'Confirmed saves',
  recovered: 'Recovered saves',
  conflict: 'Expected conflicts',
  failed: 'Failed saves',
  unresolved: 'Unresolved saves',
  cancelled: 'Cancelled or superseded',
};
const duration = value => value === null ? 'Insufficient coverage' : `${(value / 1000).toFixed(2)} s`;

export default function SaveReliabilitySection() {
  const [days, setDays] = useState(7);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setSummary(null);
    setError('');
    base44.functions.invoke('manageSystemHealthIncident', { action: 'save_reliability_summary', days })
      .then(response => { if (active) setSummary(response.data); })
      .catch(error => { if (active) setError(error.response?.data?.error || 'Could not load save reliability.'); });
    return () => { active = false; };
  }, [days]);

  return (
    <section className="mb-6 rounded-xl border border-[#DCDBD6] bg-white p-4 text-sm text-[#1B1A1A]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Save reliability</h2>
        <label className="flex items-center gap-2">Save reporting window
          <select className="rounded border p-1.5" value={days} onChange={event => setDays(Number(event.target.value))}>
            <option value="1">24 hours</option><option value="7">7 days</option><option value="30">30 days</option>
          </select>
        </label>
      </div>
      <p className="mb-3 text-xs text-[#3E4349]">Measured production save attempts received by System Health.</p>
      {error ? <p role="alert" className="text-[#B23A3A]">{error}</p> : !summary ?
        <p role="status">Loading save reliability…</p> :
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
          {[
            ['Measured attempts', summary.total],
            ...Object.entries(outcomes).map(([key, label]) => [label, summary.counts[key]]),
            ['Median duration', duration(summary.median)],
            ['95th percentile', duration(summary.p95)],
          ].map(([label, value]) =>
            <div className="rounded bg-[#F5F4F0] p-3" key={label}>
              <dt className="text-xs text-[#3E4349]">{label}</dt><dd className="mt-1 font-semibold">{value}</dd>
            </div>)}
        </dl>}
    </section>
  );
}
