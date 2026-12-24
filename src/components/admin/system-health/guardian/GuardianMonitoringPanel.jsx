import React from 'react';

const BORDER = '#DCDBD6';
const GREEN = '#213428';
const SUBTEXT = '#3E4349';
const RED = '#B23A3A';
const AMBER = '#7A4E12';

const HEALTH = {
  not_started: { label: 'Not started', tone: AMBER, text: 'Automatic monitoring has not started yet. Assessments can still be requested from any incident.' },
  active: { label: 'Active', tone: GREEN, text: 'New incidents are assessed automatically.' },
  paused: { label: 'Paused', tone: AMBER, text: 'Guardian is paused, so new incidents are waiting. Incident recording and email alerts continue.' },
  stalled: { label: 'Stopped', tone: RED, text: 'Guardian has missed at least three runs. Incident recording and email alerts continue.' },
  failing: { label: 'Failing', tone: RED, text: 'Guardian has failed at least three runs in a row. Incident recording and email alerts continue.' },
};

export const guardianTime = (iso) => (iso
  ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : 'None yet');

function Item({ label, value, tone = GREEN }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: '#737373' }}>{label}</div>
      <div style={{ fontSize: 14, marginTop: 2, color: tone, fontWeight: 600 }}>{value}</div>
    </div>
  );
}

/** Whether Guardian itself is working. The System Health Watchdog checks the
 *  same records separately, so this never relies on Guardian's own word. */
export default function GuardianMonitoringPanel({ monitoring }) {
  if (!monitoring) {
    return <p role="alert" style={{ fontSize: 13, color: RED }}>Guardian's monitoring record could not be read.</p>;
  }
  const health = HEALTH[monitoring.health] || HEALTH.not_started;
  return (
    <section style={{ background: '#FFFFFF', border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, marginBottom: 16 }}>
      <h2 style={{ margin: 0, fontSize: 17, color: GREEN }}>
        Automatic monitoring: <span style={{ color: health.tone }}>{health.label}</span>
      </h2>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: SUBTEXT }}>{health.text}</p>
      {monitoring.health !== 'not_started' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14, marginTop: 16 }}>
          <Item label="Last attempted" value={guardianTime(monitoring.lastAttemptAt)} />
          <Item label="Last successful" value={guardianTime(monitoring.lastSuccessAt)} />
          <Item label="Last assessment" value={guardianTime(monitoring.lastAssessedAt)} />
          <Item label="Waiting to be assessed" value={monitoring.outstandingCapped ? 'More than 100' : monitoring.outstanding} tone={monitoring.outstandingCapped ? AMBER : GREEN} />
          <Item label="Failed assessments" value={monitoring.awaitingRetry ? `${monitoring.failedAssessments}, ${monitoring.awaitingRetry} to retry` : monitoring.failedAssessments} tone={monitoring.failedAssessments ? RED : GREEN} />
          <Item label="Failed runs in a row" value={monitoring.consecutiveFailures} tone={monitoring.consecutiveFailures ? RED : GREEN} />
        </div>
      )}
    </section>
  );
}