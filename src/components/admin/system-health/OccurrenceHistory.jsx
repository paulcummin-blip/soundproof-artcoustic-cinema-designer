import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import IncidentDetailDrawer from './IncidentDetailDrawer';
import { SeverityBadge } from './IncidentStatusBadge';

const fields = [
  ['account_id', 'Dealer account ID'], ['project_id', 'Project ID'], ['version_id', 'Design version ID'],
  ['operation', 'Operation type'], ['frontend_build_id', 'Frontend build ID'], ['backend_release_id', 'Backend release ID'],
];
const missingLabels = {
  account_id: 'account', project_id: 'project', version_id: 'version',
  frontend_build_id: 'frontend build', backend_release_id: 'backend release',
};
const day = 86400000;

function searchWindow(form) {
  if (form.preset !== 'custom') {
    const now = Date.now();
    return { start: new Date(now - Number(form.preset) * day).toISOString(), end: new Date(now).toISOString() };
  }
  return { start: form.from ? new Date(form.from + 'T00:00').toISOString() : '',
    end: form.to ? new Date(new Date(form.to + 'T00:00').setDate(new Date(form.to + 'T00:00').getDate() + 1)).toISOString() : '' };
}

export default function OccurrenceHistory() {
  const [form, setForm] = useState({ preset: '7' });
  const [request, setRequest] = useState(() => ({ ...searchWindow({ preset: '7' }), page: 1 }));
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    base44.functions.invoke('manageSystemHealthIncident', { action: 'list_occurrences', ...request })
      .then(response => { if (active) setResult(response.data); })
      .catch(error => { if (active) setError(error.response?.data?.error || 'Could not load incident history.'); });
    return () => { active = false; };
  }, [request, refresh]);

  function apply(event) {
    event.preventDefault();
    const values = Object.fromEntries([...fields.map(([key]) => key), 'severity'].map(key => [key, form[key]?.trim() || '']));
    setRequest({ ...values, ...searchWindow(form), page: 1 });
  }

  async function open(row) {
    setOpening(true);
    setError('');
    try {
      setDetail(await base44.entities.SystemHealthIncident.get(row.incident_id));
      setFocusId(row.id);
    } catch {
      setError('Could not open the linked incident.');
    } finally {
      setOpening(false);
    }
  }

  return (
    <section className="mb-6 rounded-xl border border-[#DCDBD6] bg-white p-4 text-sm text-[#1B1A1A]">
      <h2 className="mb-3 text-base font-semibold">Incident occurrence history</h2>
      <form onSubmit={apply} className="mb-4 flex flex-wrap items-end gap-3 [&_input]:rounded [&_input]:border [&_input]:p-1.5 [&_select]:rounded [&_select]:border [&_select]:p-1.5">
        <label className="grid gap-1">Date range
          <select value={form.preset} onChange={event => setForm({ ...form, preset: event.target.value })}>
            <option value="1">24 hours</option><option value="7">7 days</option>
            <option value="30">30 days</option><option value="custom">Custom</option>
          </select>
        </label>
        {form.preset === 'custom' && [['from', 'From (local date)'], ['to', 'Through (local date)']].map(([key, label]) =>
          <label key={key} className="grid gap-1">{label}
            <input required type="date" value={form[key] || ''} onChange={event => setForm({ ...form, [key]: event.target.value })} />
          </label>)}
        {fields.map(([key, label]) =>
          <label key={key} className="grid gap-1">{label}
            <input maxLength={128} value={form[key] || ''} onChange={event => setForm({ ...form, [key]: event.target.value })} />
          </label>)}
        <label className="grid gap-1">Severity
          <select value={form.severity || ''} onChange={event => setForm({ ...form, severity: event.target.value })}>
            <option value="">Any</option>
            {['critical', 'high', 'medium', 'low'].map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <button className="rounded bg-[#213428] px-3 py-1.5 text-white">Apply filters</button>
      </form>
      {error && <p role="alert" className="mb-2 text-[#B23A3A]">{error}</p>}
      {!result && !error && <p role="status">Loading occurrence history…</p>}
      {result && <>
        <p className="font-semibold">{result.total} occurrences · {result.affectedDealers} distinct dealer accounts · {result.affectedProjects} distinct projects</p>
        <p className="mt-1 text-xs text-[#3E4349]">Missing attribution · account type {result.unknownAccountType} distinct accounts · {Object.entries(result.missing).map(([key, count]) => `${missingLabels[key]} ${count}`).join(' · ')}</p>
        <p className="mt-1 text-xs text-[#3E4349]">Insufficient coverage for operation success rates.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F4F0]"><tr>{['Detected', 'Operation', 'Severity', 'Account / Project / Version', 'Frontend / Backend', 'Incident'].map(title => <th className="p-2" key={title}>{title}</th>)}</tr></thead>
            <tbody>{result.rows.map(row =>
              <tr key={row.id} className="border-b border-[#DCDBD6]">
                <td className="p-2">{new Date(row.timestamp).toLocaleString('en-GB')}</td>
                <td className="p-2">{row.operation || 'Unknown'}<br />{row.error_code}<br />{row.test_run_id ? 'Controlled test' : row.runtime_environment || 'Unknown environment'}</td>
                <td className="p-2"><SeverityBadge severity={row.severity} /></td>
                <td className="p-2">{['account_id', 'project_id', 'version_id'].map(key => <div key={key}>{row[key] || `Unknown ${missingLabels[key]}`}</div>)}</td>
                <td className="p-2">{row.frontend_build_id || 'Unknown frontend'}<br />{row.backend_release_id || 'Unknown backend'}</td>
                <td className="p-2">{row.incident_id ? <button type="button" className="underline" disabled={opening} onClick={() => open(row)}>{row.incident_reference || 'Open incident'}</button> : 'No linked incident'}</td>
              </tr>)}</tbody>
          </table>
        </div>
        {!result.total && <p className="mt-2">No occurrences match these filters.</p>}
        {result.total > result.pageSize && <nav aria-label="Occurrence pages" className="mt-3 flex items-center gap-3">
          <button type="button" disabled={result.page <= 1} className="underline disabled:opacity-40" onClick={() => setRequest({ ...request, page: result.page - 1 })}>Previous</button>
          <span>Page {result.page} of {Math.ceil(result.total / result.pageSize)}</span>
          <button type="button" disabled={result.page * result.pageSize >= result.total} className="underline disabled:opacity-40" onClick={() => setRequest({ ...request, page: result.page + 1 })}>Next</button>
        </nav>}
      </>}
      {detail && <IncidentDetailDrawer incident={detail} focusOccurrenceId={focusId} onClose={() => { setDetail(null); setFocusId(null); }}
        onUpdated={() => { setDetail(null); setRefresh(value => value + 1); }} />}
    </section>
  );
}