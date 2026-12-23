import React, { useState } from 'react';

const BORDER = '#DCDBD6';
const GREEN = '#213428';
const SUBTEXT = '#3E4349';

function Field({ label, value, tone }) {
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#737373' }}>{label}</div>
      <div style={{ fontSize: 14, marginTop: 3, color: tone || GREEN, fontWeight: 600 }}>{value}</div>
    </div>
  );
}

const when = (iso) => {
  if (!iso) return 'None recorded';
  try {
    return new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
};

export default function GuardianStatusPanel({ status, summary, busy, onPause, onResume }) {
  const [reason, setReason] = useState('');
  if (!status) return null;

  const paused = status.paused === true;
  const invalid = status.configurationValid === false;

  return (
    <section style={{ background: '#FFFFFF', border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17, color: GREEN }}>Guardian operational control</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: SUBTEXT, maxWidth: 640 }}>
            Guardian is a read-only diagnostic service. It cannot change a project, an engineering result, an incident or its own permissions.
          </p>
        </div>
        <span style={{
          padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700,
          border: `1px solid ${paused || invalid ? '#E0C9A6' : BORDER}`,
          background: paused || invalid ? '#FBF3E6' : '#EDF3EF',
          color: paused || invalid ? '#7A4E12' : GREEN,
        }}>
          {invalid ? 'Configuration invalid' : paused ? 'Paused' : 'Enabled'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 16, marginTop: 18 }}>
        <Field label="Authority level" value={status.authorityLabel} />
        <Field label="Maximum available" value={`Level ${status.maximumAuthorityLevel} · Observe`} />
        <Field label="Monitoring mode" value="On demand" />
        <Field label="Guardian version" value={status.versions?.guardian || '—'} />
        <Field label="Diagnostic rules" value={status.versions?.diagnosticRules || '—'} />
        <Field label="Last successful assessment" value={when(summary?.lastSuccessfulAssessmentAt)} tone={summary?.lastSuccessfulAssessmentAt ? GREEN : SUBTEXT} />
        <Field label="Last AI assessment" value={when(summary?.ai?.lastSuccessAt)} tone={summary?.ai?.lastSuccessAt ? GREEN : SUBTEXT} />
        <Field label="Last failed assessment" value={when(summary?.lastFailedAssessmentAt)} tone={summary?.lastFailedAssessmentAt ? '#B23A3A' : SUBTEXT} />
      </div>

      <p style={{ margin: '14px 0 0', fontSize: 12, color: SUBTEXT, lineHeight: 1.6 }}>
        Guardian runs only when a master administrator asks it to. There is no schedule, no heartbeat and no continuous incident coverage, so a quiet period is not a Guardian failure.
        {paused && status.pausedAt ? ` Paused ${when(status.pausedAt)}${status.pausedBy ? ` by ${status.pausedBy}` : ''}${status.pauseReason ? `: ${status.pauseReason}` : '.'}` : ''}
      </p>
      {invalid && (
        <p role="alert" style={{ margin: '10px 0 0', fontSize: 13, color: '#B23A3A', fontWeight: 600 }}>
          Guardian's stored configuration is not valid, so all new diagnostic processing is blocked. System Health and email alerts are unaffected.
        </p>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 16, flexWrap: 'wrap' }}>
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Optional reason, recorded in the audit history"
          aria-label="Reason for pausing or resuming Guardian"
          style={{ flex: '1 1 260px', padding: '9px 12px', fontSize: 13, border: `1px solid ${BORDER}`, borderRadius: 8, fontFamily: 'inherit', color: GREEN }}
        />
        {paused ? (
          <button
            type="button"
            disabled={busy}
            onClick={async () => { if (await onResume(reason)) setReason(''); }}
            style={{ padding: '9px 18px', fontSize: 13, fontWeight: 700, background: GREEN, color: '#FFFFFF', border: 'none', borderRadius: 8, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'inherit' }}
          >
            Resume Guardian
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={async () => { if (await onPause(reason)) setReason(''); }}
            style={{ padding: '9px 18px', fontSize: 13, fontWeight: 700, background: '#FFFFFF', color: '#B23A3A', border: '1px solid #B23A3A', borderRadius: 8, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'inherit' }}
          >
            Pause Guardian
          </button>
        )}
      </div>
    </section>
  );
}