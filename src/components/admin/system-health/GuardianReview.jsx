import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { assessOccurrence } from './guardianAssessment';
import { guardianCall, guardianErrorCode, guardianErrorText } from './guardian/useGuardianState';

const TIMEOUT_MS = 45000;

/**
 * The deterministic assessment is produced here, from the evidence already on
 * screen, so it stays available whether Guardian is paused, unavailable or
 * misconfigured. The optional AI second opinion and the recording of either
 * assessment both go through the manageGuardian backend function, which decides
 * from the stored pause state and authority level before anything runs.
 */
export default function GuardianReview({ current, incidentId }) {
  const assessment = assessOccurrence(current);
  const [mode, setMode] = useState(null);
  const [recorded, setRecorded] = useState(null);
  const [review, setReview] = useState('');
  const [error, setError] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    guardianCall('status')
      .then((status) => { if (active) setBlocked(status?.paused ? 'Guardian is paused. The evidence below remains available, but no new assessment may begin.' : null); })
      .catch(() => { if (active) setBlocked(null); });
    return () => { active = false; };
  }, []);

  const finding = {
    rule: assessment.rule,
    finding: assessment.finding,
    evidence: assessment.evidence,
    unknown: assessment.unknown,
    next: assessment.next,
    correction: assessment.correction,
  };

  const handleRefusal = (err) => {
    const code = guardianErrorCode(err);
    if (code === 'guardian_paused' || code === 'guardian_authority_insufficient' || code === 'guardian_configuration_invalid') {
      setBlocked(guardianErrorText(err));
      return true;
    }
    return false;
  };

  const record = async () => {
    setBusy(true); setError(null);
    try {
      const result = await guardianCall('assess', { incident_id: incidentId, occurrence_id: current?.occurrence_id, mode: 'recorded', finding });
      setRecorded(result?.assessment?.assessment_id || null);
    } catch (err) {
      if (!handleRefusal(err)) setError(guardianErrorText(err));
    } finally { setBusy(false); }
  };

  const secondOpinion = async () => {
    setBusy(true); setError(null); setMode('ai');
    let permit = null;
    let assessmentId = null;
    let dispatched = false;
    try {
      const begun = await guardianCall('assess', { incident_id: incidentId, occurrence_id: current?.occurrence_id, mode: 'ai', finding });
      permit = begun?.permit;
      assessmentId = begun?.assessment?.assessment_id;
      if (!permit) throw new Error('Guardian did not authorise the request.');
      setRecorded(assessmentId);

      const api = base44.agents;
      const convo = await api.createConversation({ agent_name: 'adi_guardian', metadata: { name: 'Guardian diagnostic review' } });
      dispatched = true;
      await api.addMessage(convo, {
        role: 'user',
        content: `${begun.aiEvidenceText}\nDeterministic finding: ${assessment.finding} Next check: ${assessment.next}`,
      });

      const answer = await new Promise((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
        const poll = async () => {
          try {
            const data = await api.getConversation(convo.id);
            const reply = data.messages?.find((m) => m.role === 'assistant' && typeof m.content === 'string' && m.content.trim());
            if (reply) { clearTimeout(deadline); resolve(reply.content); return; }
            setTimeout(poll, 2000);
          } catch (err) { clearTimeout(deadline); reject(err); }
        };
        poll();
      });

      await guardianCall('complete_ai_opinion', {
        assessment_id: assessmentId, permit, opinion: answer,
        provider: 'base44', model: 'adi_guardian',
      });
      setReview(answer);
    } catch (err) {
      if (permit && assessmentId) {
        await guardianCall('complete_ai_opinion', {
          assessment_id: assessmentId, permit,
          failed: true,
          failure_reason: err?.message === 'timeout' ? 'execution_timeout' : 'provider_unavailable',
          dispatched,
        }).catch(() => {});
      }
      if (!handleRefusal(err)) {
        setError(err?.message === 'timeout'
          ? 'The second opinion did not arrive in time. The deterministic evidence above is unaffected.'
          : 'The AI second opinion is unavailable. The deterministic evidence above is unaffected.');
      }
    } finally { setBusy(false); setMode(null); }
  };

  return (
    <section aria-label="ADI Guardian" style={{ background: '#f3f6f2', border: '1px solid #cddacf', borderRadius: 12, padding: 16, marginBottom: 20, fontSize: 13, lineHeight: 1.5, color: '#213428' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>ADI Guardian</strong>
        <small>READ ONLY · LEVEL 1</small>
      </div>
      <div style={{ fontSize: 16, margin: '10px 0', fontWeight: 600 }}>{assessment.finding}</div>
      <p>{assessment.evidence} {assessment.correction && `${assessment.correction}.`}</p>
      <p style={{ marginTop: 6 }}>{assessment.unknown}</p>
      <div style={{ borderTop: '1px solid #cddacf', marginTop: 12, paddingTop: 10 }}>
        <strong>Next check</strong>
        <p>{assessment.next}</p>
      </div>

      <div aria-live="polite" style={{ marginTop: 12 }}>
        {review ? <><strong>Agent opinion · unverified</strong><p>{review}</p></> : null}
        {blocked ? (
          <p style={{ margin: 0 }}>{blocked}</p>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              disabled={busy}
              onClick={secondOpinion}
              style={{ background: '#213428', color: 'white', padding: '8px 14px', borderRadius: 7, border: 'none', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'inherit' }}
            >
              {busy && mode === 'ai' ? 'Reviewing…' : 'Ask Guardian for a second opinion'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={record}
              style={{ background: 'transparent', color: '#213428', padding: '8px 14px', borderRadius: 7, border: '1px solid #cddacf', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'inherit' }}
            >
              Record this assessment
            </button>
          </div>
        )}
        <div style={{ fontSize: 12, marginTop: 6 }}>
          A second opinion is sent to the Guardian agent as bounded, sanitised evidence only, and is recorded in the Guardian history. Recording an assessment sends nothing to a provider.
        </div>
        {recorded && <p style={{ marginTop: 6, fontSize: 12 }}>Recorded as {recorded}.</p>}
        {error && <p>{error}</p>}
      </div>
    </section>
  );
}