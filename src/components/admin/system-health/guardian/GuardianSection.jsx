import React, { useState } from 'react';
import useGuardianState, { guardianCall } from './useGuardianState';
import GuardianMonitoringPanel from './GuardianMonitoringPanel';
import GuardianBriefing from './GuardianBriefing';
import GuardianStatusPanel from './GuardianStatusPanel';
import GuardianSummaryStats from './GuardianSummaryStats';
import GuardianPermissions from './GuardianPermissions';
import GuardianAssessmentHistory from './GuardianAssessmentHistory';

const GREEN = '#213428';
const SUBTEXT = '#3E4349';

function Warning({ children }) {
  return (
    <div role="alert" style={{ background: '#FBEAEA', border: '1px solid #B23A3A', borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: '#7A1F1F', lineHeight: 1.5 }}>
      {children}
    </div>
  );
}

/** The Guardian section inside System Health. A concise operational summary
 *  first, then the evidence behind it. Nothing here can change a project, an
 *  incident, an alert recipient or Guardian's own permissions. */
export default function GuardianSection() {
  const [days, setDays] = useState(7);
  const guardian = useGuardianState(days);
  const [review,setReview] = useState(null);
  const checkTestCosts = async () => {
    setReview({busy:true});
    try { setReview(await guardianCall('review_test_costs')); }
    catch { setReview({failed:true}); }
  };
  const { status, briefing, summary, history, loading, busy, error } = guardian;

  const breakerOpen = status?.ai?.breakerOpen === true;
  const controlUnavailable = status && status.controlAvailable === false;

  return (
    <section style={{ marginBottom: 24 }}>
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontSize: 22, color: GREEN }}>Guardian</h2>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: SUBTEXT, maxWidth: 780 }}>
          Independent, read-only diagnostic supervision of System Health incidents. Guardian works at Level 1 authority and cannot recover, close, suppress or change anything.
        </p>
      </div>

      {error && <Warning>{error}</Warning>}
      {controlUnavailable && (
        <Warning>The Guardian control record could not be read, so no new diagnostic processing may begin. System Health and email alerts are unaffected.</Warning>
      )}
      {breakerOpen && (
        <Warning>Recent Guardian AI requests failed. Further AI processing is blocked until the failure window clears. Recorded assessments and System Health continue normally.</Warning>
      )}
      {status && status.configurationValid === false && (
        <Warning>Guardian's stored configuration is not valid. Execution is blocked until it is corrected. Guardian cannot change this itself.</Warning>
      )}

      {status && (
        <>
          <GuardianMonitoringPanel monitoring={status.monitoring} />
          {status.testCostsAvailable && (
            <div style={{marginBottom:16,fontSize:13,color:SUBTEXT}}>
              <button type="button" className="rounded-md border px-3 py-2" onClick={checkTestCosts}
                disabled={busy || review?.busy || status.paused || controlUnavailable}>
                {review?.busy ? 'Checking…' : 'Review pending Test Data costs'}
              </button>
              <div role="status">
                {review?.failed && 'Could not check Test Data costs.'}
                {review?.blocked && 'Guardian monitoring is unavailable or paused.'}
                {review?.documents && <p>{review.reviewed} records checked. {review.pending ? 'Further checks pending.' : 'No pending records.'} Test only. No email sent.</p>}
                {review?.documents?.map((item,i)=><p key={i}>
                  {item.document === 'technical_report' ? 'Technical Report' : 'Client Proposal'} · {item.calls} calls including retries · {item.pence == null ? 'At least '+item.lowerPence.toFixed(2)+'p estimated (incomplete usage)' : item.pence.toFixed(2)+'p estimated'}{item.over ? ' · Above 50p' : ''}
                </p>)}
              </div>
            </div>
          )}
          <GuardianBriefing briefing={briefing} notStarted={status.monitoring?.health === 'not_started'} onChanged={guardian.reload} />
        </>
      )}

      <GuardianStatusPanel
        status={status}
        summary={summary}
        busy={busy}
        onPause={guardian.pause}
        onResume={guardian.resume}
      />

      <GuardianSummaryStats summary={summary} days={days} onDaysChange={setDays} loading={loading} />

      <GuardianPermissions status={status} />

      <GuardianAssessmentHistory
        history={history}
        classifications={status?.classifications}
        busy={busy}
        onReview={guardian.review}
      />
    </section>
  );
}