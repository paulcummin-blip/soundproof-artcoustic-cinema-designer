import React from 'react';
import GuardianReviewForm from './GuardianReviewForm';

const BORDER = '#DCDBD6';
const GREEN = '#213428';
const SUBTEXT = '#3E4349';

const STATUS_TONE = {
  completed: { color: '#1F5130', background: '#EDF3EF' },
  failed: { color: '#B23A3A', background: '#FBEAEA' },
  incomplete: { color: '#7A4E12', background: '#FBF3E6' },
  running: { color: '#1F4A6B', background: '#EDF2F7' },
};

const when = (iso) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
};

const TRIGGER_LABEL = {
  administrator_recorded: 'Recorded assessment',
  administrator_ai_request: 'AI second opinion',
};

function Row({ label, value }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div style={{ display: 'flex', gap: 10, fontSize: 12, lineHeight: 1.6 }}>
      <span style={{ width: 150, flexShrink: 0, color: '#737373', fontWeight: 600 }}>{label}</span>
      <span style={{ color: GREEN, wordBreak: 'break-word' }}>{value}</span>
    </div>
  );
}

export default function GuardianAssessmentHistory({ history, classifications, busy, onReview }) {
  const assessments = history?.assessments || [];
  const reviews = history?.reviews || {};

  return (
    <section style={{ background: '#FFFFFF', border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20 }}>
      <h2 style={{ margin: 0, fontSize: 17, color: GREEN }}>Guardian assessment history</h2>
      <p style={{ margin: '4px 0 14px', fontSize: 13, color: SUBTEXT, maxWidth: 760 }}>
        Every assessment is kept as it was produced. A repeat or a refinement is a new, linked entry, and an administrator's opinion is a separate appended review. Nothing here can be edited or deleted.
      </p>

      {!assessments.length ? (
        <p style={{ fontSize: 13, color: SUBTEXT }}>
          No assessment has been recorded in this period. Guardian is on demand, so this is not a failure.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {assessments.map((row) => {
            const review = reviews[row.assessment_id] || null;
            const tone = STATUS_TONE[row.status] || STATUS_TONE.incomplete;
            return (
              <details key={row.assessment_id} style={{ border: `1px solid ${BORDER}`, borderRadius: 10, padding: '10px 12px', background: '#FFFFFF' }}>
                <summary style={{ cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', listStyle: 'none' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 999, color: tone.color, background: tone.background }}>
                    {row.status}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: GREEN }}>
                    {row.incident_reference || row.incident_id}
                  </span>
                  <span style={{ fontSize: 12, color: SUBTEXT }}>
                    {TRIGGER_LABEL[row.trigger_type] || row.trigger_type} · {when(row.requested_at)}
                  </span>
                  {review && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#1F4A6B', marginLeft: 'auto' }}>
                      Reviewed: {review.classification?.replace(/_/g, ' ')}
                    </span>
                  )}
                  {!review && row.status !== 'running' && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#7A4E12', marginLeft: 'auto' }}>Awaiting review</span>
                  )}
                </summary>

                <div style={{ display: 'grid', gap: 2, marginTop: 10 }}>
                  <Row label="Assessment" value={row.assessment_id} />
                  <Row label="Rule" value={row.deterministic_rule} />
                  <Row label="Finding" value={row.deterministic_finding} />
                  <Row label="Evidence" value={row.deterministic_evidence} />
                  <Row label="Not established" value={row.deterministic_unknown} />
                  <Row label="Next check" value={row.deterministic_next} />
                  <Row label="AI opinion" value={row.ai_text} />
                  <Row label="Provider" value={[row.provider, row.model].filter(Boolean).join(' · ')} />
                  <Row label="Provider usage" value={row.provider_usage ? `${row.provider_usage.prompt_tokens ?? '—'} in · ${row.provider_usage.completion_tokens ?? '—'} out` : null} />
                  <Row label="Failure reason" value={row.failure_reason} />
                  <Row label="Attempt" value={row.attempt_number} />
                  <Row label="Supersedes" value={row.supersedes_assessment_id} />
                  <Row label="Authority level" value={`Level ${row.authority_level}`} />
                  <Row label="Guardian version" value={`${row.guardian_version} · ${row.diagnostic_rules_version}`} />
                  <Row label="Application revision" value={row.application_revision} />
                  <Row label="Evidence reference" value={row.evidence_reference} />
                  <Row label="Duration" value={row.duration_ms != null ? `${(row.duration_ms / 1000).toFixed(1)} s` : null} />
                  <Row label="Paused mid-request" value={row.paused_during_request ? 'Yes. The dispatched request was not cancelled and its outcome is recorded.' : null} />
                  <Row label="Invoked by" value={row.invoked_by_name} />
                  {review && <Row label="Review" value={`${review.classification?.replace(/_/g, ' ')}${review.comment ? ` · ${review.comment}` : ''}${review.established_cause ? ` · Established cause: ${review.established_cause}` : ''}`} />}
                </div>

                {row.status !== 'running' && (
                  <GuardianReviewForm
                    assessmentId={row.assessment_id}
                    existing={review}
                    classifications={classifications}
                    busy={busy}
                    onSubmit={onReview}
                  />
                )}
              </details>
            );
          })}
        </div>
      )}
      {history?.truncated && (
        <p style={{ margin: '10px 0 0', fontSize: 12, color: SUBTEXT }}>Showing the most recent assessments only.</p>
      )}
    </section>
  );
}