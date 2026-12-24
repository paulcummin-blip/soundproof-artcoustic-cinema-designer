import React, { useState } from 'react';
import { Paperclip } from 'lucide-react';
import { callLocalPricing } from './localPricingClient';

export const STATUS_LABELS = { received: 'Received', in_review: 'In review', completed: 'Completed' };
const regions = new Intl.DisplayNames(['en-GB'], { type: 'region' });
const territoryName = (code) => regions.of(code === 'UK' ? 'GB' : code);
// The record's time is UTC and may carry no zone.
const when = (value) => new Date(/Z|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const NOTICE = {
  failed: 'The email notification was not delivered.',
  pending: 'The email notification was not sent.',
  sending: 'The email notification was not confirmed.',
  not_required: 'No email was sent because administrator alerts are switched off.',
};

export default function LocalPricingRequestCard({ request, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (work, onFail) => {
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e.message); onFail?.(); }
    setBusy(false);
  };
  // The tab is opened by the tap itself, so tablets do not block it.
  const openFile = () => {
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    run(async () => {
      const { url } = await callLocalPricing('attachment', { id: request.id });
      if (tab) tab.location.href = url; else window.location.href = url;
    }, () => tab?.close());
  };
  const update = (action, input) => run(async () => onChanged(await callLocalPricing(action, { id: request.id, ...input })), action === 'set_status' ? () => onChanged(null) : null);

  const facts = [
    ['Territory', territoryName(request.territory)], ['Currency', request.currency],
    ['Contact', <>{request.contact_name}<br /><a className="break-all underline" href={`mailto:${request.email}`}>{request.email}</a></>],
    ['Account', request.account_name || 'Sound Proof administrator'],
  ];

  return (
    <article className="rounded-xl border border-[#DCDBD6] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-base font-bold">{request.company_name}</h2>
          <p className="text-sm text-[#625143]">{when(request.created_date)}</p>
        </div>
        <label className="text-sm">
          <span className="sr-only">Status</span>
          <select className="min-h-11 rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm font-semibold text-[#213428]" disabled={busy} value={request.status}
            onChange={(e) => update('set_status', { from: request.status, to: e.target.value })}>
            {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm lg:grid-cols-4">
        {facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-[#625143]">{label}</dt><dd className="break-words">{value}</dd></div>)}
      </dl>
      {request.message && <p className="mt-4 whitespace-pre-wrap break-words border-t border-[#E7E5E1] pt-4 text-sm">{request.message}</p>}
      {request.attachment && (
        <button type="button" disabled={busy} onClick={openFile} className="mt-4 inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-[#DCDBD6] px-3 py-2 text-left text-sm font-semibold text-[#213428]">
          <Paperclip className="h-4 w-4 shrink-0" /><span className="min-w-0 break-all">{request.attachment.file_name} ({Math.max(1, Math.round(request.attachment.size / 1024))} KB)</span>
        </button>
      )}
      {NOTICE[request.notification_status] && (
        <p className="mt-4 text-sm text-[#625143]">{NOTICE[request.notification_status]}{' '}
          {request.notification_status !== 'not_required' && <button type="button" disabled={busy} className="min-h-11 font-semibold underline" onClick={() => update('notify_again')}>Send again</button>}
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    </article>
  );
}