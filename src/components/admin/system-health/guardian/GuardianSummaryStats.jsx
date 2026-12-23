import React from 'react';

const BORDER = '#DCDBD6';
const GREEN = '#213428';
const SUBTEXT = '#3E4349';

const WINDOWS = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 0, label: 'All history' },
];

function Stat({ label, value, note, tone }) {
  return (
    <div style={{ border: `1px solid ${BORDER}`, borderRadius: 10, padding: '10px 12px', background: '#FFFFFF' }}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: '#737373' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: tone || GREEN, marginTop: 2, lineHeight: 1.2 }}>{value}</div>
      {note && <div style={{ fontSize: 11, color: SUBTEXT, marginTop: 2, lineHeight: 1.4 }}>{note}</div>}
    </div>
  );
}

const unavailable = 'Not available';

export default function GuardianSummaryStats({ summary, days, onDaysChange, loading }) {
  const totals = summary?.totals;
  const reviews = summary?.reviews;
  const ai = summary?.ai;

  const accuracy = reviews?.accuracyPercent == null
    ? 'Not established'
    : `${reviews.accuracyPercent}%`;
  const accuracyNote = reviews?.accuracyBasis
    ? `Based on ${reviews.accuracyBasis} independently reviewed assessment${reviews.accuracyBasis === 1 ? '' : 's'}`
    : 'No assessment has been independently reviewed yet';

  const usage = ai?.providerUsage
    ? `${ai.providerUsage.assessments} requests · ${(ai.providerUsage.prompt_tokens ?? 0) + (ai.providerUsage.completion_tokens ?? 0)} tokens`
    : unavailable;

  return (
    <section style={{ background: '#FFFFFF', border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 17, color: GREEN }}>Guardian activity</h2>
        <div role="group" aria-label="Reporting window" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {WINDOWS.map((w) => (
            <button
              key={w.days}
              type="button"
              onClick={() => onDaysChange(w.days)}
              aria-pressed={days === w.days}
              style={{
                padding: '6px 12px', fontSize: 12, fontWeight: 600, borderRadius: 999, fontFamily: 'inherit',
                border: `1px solid ${days === w.days ? GREEN : BORDER}`,
                background: days === w.days ? GREEN : '#FFFFFF',
                color: days === w.days ? '#FFFFFF' : SUBTEXT, cursor: 'pointer',
              }}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {loading && !summary ? (
        <p style={{ marginTop: 14, fontSize: 13, color: SUBTEXT }}>Reading Guardian history…</p>
      ) : !summary ? (
        <p style={{ marginTop: 14, fontSize: 13, color: SUBTEXT }}>Guardian history is unavailable.</p>
      ) : (
        <>
          <p style={{ margin: '10px 0 0', fontSize: 12, color: SUBTEXT }}>
            {summary.window?.label}
            {summary.truncated ? ' · showing the most recent records only' : ''}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 14 }}>
            <Stat label="Distinct incidents" value={totals.uniqueIncidents} note="Incidents with at least one assessment" />
            <Stat label="Occurrences assessed" value={totals.uniqueOccurrences} note="Individual failures looked at" />
            <Stat label="Assessment attempts" value={totals.assessmentsRequested} note={`${totals.inFlight} in progress`} />
            <Stat label="Completed assessments" value={totals.completed} note="Finished and recorded" />
            <Stat label="Failed assessments" value={totals.failed} note="Provider or recording failure" tone={totals.failed ? '#B23A3A' : GREEN} />
            <Stat label="Incomplete" value={totals.incomplete} note="Abandoned, never counted as assessed" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 10 }}>
            <Stat label="Specific findings" value={summary.findings.withSpecificFinding} note="A diagnostic rule matched" />
            <Stat label="Insufficient evidence" value={summary.findings.insufficientEvidence} note="No rule matched, stated honestly" />
            <Stat label="Awaiting review" value={summary.findings.awaitingReview} note="Completed, not yet reviewed" />
            <Stat label="AI provider failures" value={ai.providerFailures} note={`${ai.failed} of ${ai.requested} requests failed`} tone={ai.providerFailures ? '#B23A3A' : GREEN} />
            <Stat label="Blocked operations" value={totals.blockedOperations} note="Refused by the oversight authority" />
            <Stat label="Provider usage" value={usage} note="Only what the provider actually reported" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 10 }}>
            <Stat label="Reviewed assessments" value={reviews.reviewed} note="Independently assessed by an administrator" />
            <Stat label="Correct" value={reviews.correct} tone={GREEN} />
            <Stat label="Partially correct" value={reviews.partiallyCorrect} />
            <Stat label="Incorrect" value={reviews.incorrect} tone={reviews.incorrect ? '#B23A3A' : GREEN} />
            <Stat label="Unsafe recommendations" value={reviews.unsafeRecommendation} tone={reviews.unsafeRecommendation ? '#B23A3A' : GREEN} />
            <Stat label="Diagnostic accuracy" value={accuracy} note={accuracyNote} />
          </div>

          <p style={{ margin: '12px 0 0', fontSize: 12, color: SUBTEXT, lineHeight: 1.6 }}>
            Diagnostic coverage and diagnostic accuracy are different measurements. Coverage counts what Guardian was asked to look at; accuracy only counts assessments an administrator has independently reviewed.
            Pausing Guardian does not change any figure above, and a pause event is never counted as a failure.
          </p>
        </>
      )}
    </section>
  );
}