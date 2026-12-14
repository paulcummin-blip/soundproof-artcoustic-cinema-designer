import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import AccessJourneyGroups from '@/components/admin/system-health/AccessJourneyGroups';

const CARDS = [
  ['Base44 sign-ins observed', 'platform_authentications'],
  ['Sound Proof entry attempts', 'entries_observed'],
  ['Successful entries', 'succeeded'],
  ['Expected rejections', 'expected_rejections'],
  ['Commercial access failures', 'commercial_access_failures'],
  ['System faults', 'system_faults'],
  ['Signed in, no entry observed', 'authenticated_not_observed'],
  ['Recovered failures', 'recovered'],
  ['Unresolved failures', 'outstanding'],
  ['Entered after provider sign-in retry', 'succeeded_after_provider_retry'],
];

export default function AccessJourneySection() {
  const [days, setDays] = useState(7);
  const [showExpected, setShowExpected] = useState(false);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setSummary(null);
    setError('');
    base44.functions.invoke('manageSystemHealthIncident', { action: 'access_journey_summary', days })
      .then((response) => { if (active) setSummary(response.data); })
      .catch((e) => { if (active) setError(e.response?.data?.error || 'Could not load sign-in and access monitoring.'); });
    return () => { active = false; };
  }, [days]);

  return (
    <section className="mb-6 rounded-xl border border-[#DCDBD6] bg-white p-4 text-sm text-[#1B1A1A]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Sign-in and access</h2>
        <label className="flex items-center gap-2">Window
          <select className="rounded border p-1.5" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value="1">24 hours</option><option value="7">7 days</option><option value="30">30 days</option>
          </select>
        </label>
      </div>
      <p className="mb-3 text-xs text-[#3E4349]">
        From sign-in to a usable Sound Proof page. Sound Proof cannot see credential entry, wrong passwords or failures that happen
        on Base44's hosted sign-in page; those appear only as repeated sign-in redirects before an entry.
      </p>
      {error ? <p role="alert" className="text-[#B23A3A]">{error}</p> : !summary ? <p role="status">Loading sign-in and access…</p> : (
        <>
          <dl className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
            {CARDS.map(([name, key]) => (
              <div className="rounded bg-[#F5F4F0] p-3" key={key}>
                <dt className="text-xs text-[#3E4349]">{name}</dt>
                <dd className="mt-1 font-semibold">{summary.totals[key]}</dd>
              </div>
            ))}
          </dl>
          {summary.truncated && <p className="mb-2 text-xs text-[#8A5A00]">More attempts exist than are summarised here; narrow the window.</p>}
          <label className="mb-2 flex items-center gap-2 text-xs">
            <input type="checkbox" checked={showExpected} onChange={(e) => setShowExpected(e.target.checked)} />
            Include expected rejections (suspended, expired, not activated, deactivated)
          </label>
          <AccessJourneyGroups groups={summary.groups} showExpected={showExpected} />
        </>
      )}
    </section>
  );
}