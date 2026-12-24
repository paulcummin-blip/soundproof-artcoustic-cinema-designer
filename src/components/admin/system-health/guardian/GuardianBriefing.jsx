import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import IncidentDetailDrawer from '../IncidentDetailDrawer';
import GuardianBriefingItem from './GuardianBriefingItem';
import { guardianCall, guardianErrorText } from './useGuardianState';

const GREEN = '#213428';
const SUBTEXT = '#3E4349';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function quietLine(counts) {
  const parts = [
    counts.watch && `${plural(counts.watch, 'incident', 'incidents')} with no confirmed impact`,
    counts.background && plural(counts.background, 'background event', 'background events'),
    counts.preview && `${counts.preview} from Preview`,
    counts.closed && `${counts.closed} already closed`,
  ].filter(Boolean);
  return parts.length ? `Also assessed, no action needed: ${parts.join(', ')}.` : null;
}

/** What Guardian found, in order of what needs attention. */
export default function GuardianBriefing({ briefing, notStarted, onChanged }) {
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);
  const shown = notStarted ? preview : briefing;

  const runPreview = async () => {
    setBusy(true);
    setError(null);
    try {
      setPreview((await guardianCall('preview_monitoring')).briefing);
    } catch (err) {
      setError(guardianErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const openEvidence = async (item) => {
    setError(null);
    try {
      setOpen({ incident: await base44.entities.SystemHealthIncident.get(item.incident_id), occurrenceId: item.occurrence_id });
    } catch {
      setError('The original incident could not be opened. Please try again.');
    }
  };

  return (
    <section style={{ background: '#FFFFFF', border: '1px solid #DCDBD6', borderRadius: 12, padding: 20, marginBottom: 16 }}>
      <h2 style={{ margin: 0, fontSize: 17, color: GREEN }}>What needs your attention</h2>
      <p style={{ margin: '4px 0 14px', fontSize: 13, color: SUBTEXT }}>
        {notStarted ? 'See what the first run would report from the last 24 hours. Nothing is recorded and no email is sent.' : 'The last seven days. Repeats of the same failure are shown once.'}
      </p>
      {notStarted && (
        <button type="button" onClick={runPreview} disabled={busy} style={{ padding: '9px 18px', fontSize: 13, fontWeight: 700, background: GREEN, color: '#FFFFFF', border: 'none', borderRadius: 8, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'inherit', marginBottom: 14 }}>
          {busy ? 'Checking…' : 'Preview the first run'}
        </button>
      )}
      {error && <p role="alert" style={{ fontSize: 13, color: '#B23A3A' }}>{error}</p>}
      {!notStarted && !briefing && <p role="alert" style={{ fontSize: 13, color: '#B23A3A' }}>The summary could not be read. The incidents below are unaffected.</p>}
      {shown && (
        <>
          {shown.items.length ? (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
              {shown.items.map((item) => <GuardianBriefingItem key={item.occurrence_id} item={item} onOpen={openEvidence} />)}
            </ul>
          ) : <p style={{ margin: 0, fontSize: 14, color: GREEN }}>Nothing assessed so far needs your attention.</p>}
          {shown.more > 0 && <p style={{ margin: '10px 0 0', fontSize: 13, color: SUBTEXT }}>{plural(shown.more, 'further incident is', 'further incidents are')} listed in the assessment history.</p>}
          {quietLine(shown.counts) && <p style={{ margin: '10px 0 0', fontSize: 13, color: SUBTEXT }}>{quietLine(shown.counts)}</p>}
          {shown.emailFailures > 0 && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13, color: '#B23A3A' }}>{plural(shown.emailFailures, 'alert email was', 'alert emails were')} not delivered.</p>}
          {shown.truncated && <p style={{ margin: '10px 0 0', fontSize: 12, color: SUBTEXT }}>Based on the most recent 500 assessments.</p>}
        </>
      )}
      {open && (
        <IncidentDetailDrawer
          incident={open.incident}
          focusOccurrenceId={open.occurrenceId}
          onClose={() => setOpen(null)}
          onUpdated={() => { setOpen(null); onChanged(); }}
        />
      )}
    </section>
  );
}