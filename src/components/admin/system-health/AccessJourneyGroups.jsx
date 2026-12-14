import React, { useState } from 'react';

const KIND_LABEL = {
  expected_rejection: 'Expected rejection',
  commercial_access_failure: 'Commercial access failure',
  system_fault: 'System fault',
};
const KIND_COLOUR = {
  expected_rejection: 'text-[#3E4349]',
  commercial_access_failure: 'text-[#8A5A00]',
  system_fault: 'text-[#B23A3A]',
};
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const label = (code) => String(code || '').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

function Evidence({ entries }) {
  return (
    <ul className="mt-2 space-y-1 border-l-2 border-[#DCDBD6] pl-3 text-xs text-[#3E4349]">
      {entries.map((e) => (
        <li key={e.attempt_ref}>
          <span className="font-mono">{e.attempt_ref}</span> · {when(e.at)} · {label(e.status)}
          {e.reason ? ` · ${e.reason}` : ''}{e.http_status ? ` · HTTP ${e.http_status}` : ''}
          {e.entry_type ? ` · ${label(e.entry_type)}` : ''}{e.activation_attempted ? ' · first-admin activation' : ''}
          {e.recovered ? ` · recovered${e.late_arrival_ms != null ? ' late' : ''}${e.recovered_by_attempt_ref ? ` by ${e.recovered_by_attempt_ref}` : ''}` : ''}
          {e.stages?.length ? ` · stages: ${e.stages.map((s) => `${s.stage}${s.outcome && s.outcome !== 'ok' ? ` (${s.outcome})` : ''}`).join(' → ')}` : ''}
        </li>
      ))}
    </ul>
  );
}

export default function AccessJourneyGroups({ groups, showExpected }) {
  const [open, setOpen] = useState(null);
  const rows = groups.filter((g) => showExpected || g.kind !== 'expected_rejection');
  if (!rows.length) return <p className="text-xs text-[#3E4349]">No access failures in this window.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-xs">
        <thead className="text-[#3E4349]">
          <tr>
            {['User', 'Dealer account', 'Failure', 'Stage', 'Attempts', 'First', 'Latest', 'State', 'Reference'].map((h) => (
              <th key={h} className="px-2 py-1.5 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <React.Fragment key={g.key}>
              <tr className="cursor-pointer border-t border-[#DCDBD6] align-top hover:bg-[#F5F4F0]" onClick={() => setOpen(open === g.key ? null : g.key)}>
                <td className="px-2 py-1.5">{g.user_name || '—'}<div className="font-mono text-[10px] text-[#3E4349]">{g.user_id}</div></td>
                <td className="px-2 py-1.5">{g.account_name || g.account_id || '—'}</td>
                <td className="px-2 py-1.5">
                  <div className="font-medium">{label(g.classification)}</div>
                  <div className={KIND_COLOUR[g.kind] || ''}>{KIND_LABEL[g.kind] || 'Unclassified'}</div>
                </td>
                <td className="px-2 py-1.5">{label(g.failed_stage)}{g.reason ? <div className="text-[#3E4349]">{g.reason}</div> : null}</td>
                <td className="px-2 py-1.5">{g.attempts}</td>
                <td className="px-2 py-1.5">{when(g.first_at)}</td>
                <td className="px-2 py-1.5">{when(g.last_at)}</td>
                <td className="px-2 py-1.5">
                  {g.kind === 'expected_rejection' ? 'Expected' : g.outstanding > 0 ? <span className="font-semibold text-[#B23A3A]">Unresolved ({g.outstanding})</span> : <span className="text-[#213428]">Recovered</span>}
                </td>
                <td className="px-2 py-1.5 font-mono">{g.incident_reference || g.latest_attempt_ref}</td>
              </tr>
              {open === g.key && (
                <tr><td colSpan={9} className="px-2 pb-2"><Evidence entries={g.entries} /></td></tr>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}