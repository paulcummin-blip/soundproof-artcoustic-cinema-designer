import React from 'react';

const BORDER = '#DCDBD6';
const LABEL = { fontSize: 11, fontWeight: 700, color: '#3E4349', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 };

function formatTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

function Row({ label, value }) {
  return (
    <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
      <div style={{ width: 140, flexShrink: 0, color: '#737373', fontWeight: 600 }}>{label}:</div>
      <div style={{ color: '#0a0a0a', wordBreak: 'break-word' }}>{value}</div>
    </div>
  );
}

function Panel({ title, note, children }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={LABEL}>{title}</div>
      <div style={{ fontSize: 11, color: '#625143', marginBottom: 8 }}>{note}</div>
      <div style={{ display: 'grid', gap: 8, background: '#F5F4F0', padding: 12, borderRadius: 8, border: `1px solid ${BORDER}` }}>
        {children}
      </div>
    </div>
  );
}

const show = (value, fallback = 'Not recorded') => (value === null || value === undefined || value === '' ? fallback : value);

/**
 * Incident history (cumulative, all projects) and one occurrence, kept apart.
 * Totals are never presented as belonging to the occurrence's project.
 */
export default function IncidentHistoryPanels({ incident, view }) {
  const { history, current: occ } = view.data || {};
  const pending = view.loading ? 'Loading…' : 'Not available';
  const projects = history ? `${history.affectedProjects}${history.complete ? '' : ' or more'}` : pending;
  const unattributed = history && history.unattributed != null ? String(history.unattributed) : pending;
  return (
    <>
      <Panel title="Incident history" note="Cumulative for the whole incident, across all projects.">
        <Row label="Incident reference" value={incident.incident_reference} />
        <Row label="First detected" value={formatTime(incident.first_detected_at)} />
        <Row label="Latest occurrence" value={formatTime(history?.latestOccurrenceAt || incident.last_detected_at)} />
        <Row label="Total occurrences" value={String(history?.total ?? incident.occurrence_count ?? 1)} />
        <Row label="Affected projects" value={projects} />
        <Row label="No project attribution" value={unattributed} />
        <Row label="First occurrence" value={[incident.project_name, incident.client_name].filter(Boolean).join(' · ') || show(incident.project_id)} />
      </Panel>
      <Panel
        title={occ?.selected ? 'Selected occurrence' : 'Latest occurrence'}
        note="Only this event. Totals above do not belong to this project."
      >
        {occ ? (
          <>
            <Row label="Occurred" value={formatTime(occ.timestamp)} />
            <Row label="Environment" value={show(occ.runtime_environment)} />
            <Row label="Project" value={occ.project_id ? `${show(occ.project_name, 'Name not resolved')}${occ.client_name ? ` (${occ.client_name})` : ''} [${occ.project_id}]` : 'No project attributed'} />
            <Row label="Version" value={occ.version_id ? `${show(occ.version_name, 'Name not resolved')} [${occ.version_id}]` : 'No version attributed'} />
            <Row label="This project" value={occ.project_id && history ? `${history.currentProjectOccurrences ?? 0} of ${history.total} in this incident` : 'Not applicable'} />
            <Row label="Account" value={occ.account_id ? `${show(occ.account_name, 'Name not resolved')} [${occ.account_id}]` : 'No account attributed'} />
            <Row label="Acting user" value={occ.acting_user?.user_id
              ? `${occ.acting_user.user_id} (${occ.acting_user.source === 'operation_initiator' ? 'operation initiator' : 'authenticated session'}${occ.acting_user.role ? `, ${occ.acting_user.role}` : ''})`
              : 'Not recorded (older occurrence or no verified user)'} />
            <Row label="Acting account" value={occ.acting_user?.account_id ? occ.acting_user.account_id : 'Unknown'} />
            <Row label="Component / operation" value={`${show(occ.component)} / ${show(occ.operation)}`} />
            <Row label="Error code" value={`${show(occ.error_code)}${occ.http_status ? ` (HTTP ${occ.http_status})` : ''}`} />
            <Row label="Frontend build" value={show(occ.frontend_build_id)} />
            <Row label="Source revision" value={show(occ.source_revision)} />
            <Row label="Backend release" value={show(occ.backend_release_id)} />
            <Row label="Diagnostic message" value={`${show(occ.diagnostic_summary, 'None recorded')}${occ.error_detail ? ` ${occ.error_detail}` : ''}`} />
          </>
        ) : (
          <div style={{ fontSize: 12, color: '#3E4349' }}>
            {view.loading ? 'Loading occurrence…' : 'The occurrence record could not be read. Group details below describe the first occurrence only.'}
          </div>
        )}
      </Panel>
    </>
  );
}