import { useCallback, useEffect, useRef, useState } from 'react';
import { readEngineeringPublishTrigger } from '@/components/engineering/engineeringPublishTrigger';
import { subscribePublicationAttempt } from '@/components/engineering/publicationAcknowledgementStore';
import { useOptionalSharedBassResults } from '@/components/room/bass/bassResultsStore';
import { AUTOMATIC_RECOVERY_BUDGET_MS, nextVerificationRetryDelay, resolveResultsNotice } from './resultsNotice';

export function useResultsRecovery({ projectId, versionId, workflowStatus, canWrite = true } = {}) {
  const { loading, verificationError, designChanged, retry, checked } = workflowStatus || {};
  const bass = useOptionalSharedBassResults();
  const calculating = bass?.scopeId === projectId && bass?.versionId === versionId && bass?.calculationInProgress === true && designChanged;
  const [outcome, setOutcome] = useState(null);
  const memory = useRef({ retries: 0, nudged: false });


  useEffect(() => {
    if (!loading && !verificationError) {
      memory.current = { retries: 0, nudged: false };
      setOutcome(null);
    }
  }, [loading, verificationError]);
  useEffect(() => {
    memory.current = { retries: 0, nudged: false };
    setOutcome(null);
  }, [projectId, versionId]);

  // Only a confirmed design change warrants publication. A failed read never
  // means the underlying calculation has changed.
  useEffect(() => {
    if (!projectId || !versionId || loading || !verificationError || calculating || outcome) return;
    const m = memory.current;
    if (designChanged) {
      if (!m.nudged && canWrite) {
        m.nudged = true;
        readEngineeringPublishTrigger(projectId, versionId)?.({ passive: true });
      }
      const timer = setTimeout(() => setOutcome('stale'), AUTOMATIC_RECOVERY_BUDGET_MS);
      return () => clearTimeout(timer);
    }
    const delay = nextVerificationRetryDelay(m.retries);
    if (verificationError === 'ownership_conflict' || !retry || delay === null || /HTTP (401|403|429)/.test(verificationError)) {
      setOutcome('unavailable');
      return;
    }
    const timer = setTimeout(() => { m.retries++; retry(); }, delay);
    return () => clearTimeout(timer);
  }, [projectId, versionId, loading, verificationError, calculating, designChanged, canWrite, retry, outcome]);

  useEffect(() => {
    if (!projectId || !versionId || outcome !== 'pending') return;
    const stop = subscribePublicationAttempt(projectId, versionId, attempt => {
      if (attempt.status === 'acknowledged') {
        // The workflow also subscribes to durable changes. Its retry guard
        // joins an active verification and never marks a document ready here.
        setOutcome('checked');
        retry?.();
      } else if (attempt.status === 'failed') setOutcome('failed');
      else if (attempt.status === 'not_ready') setOutcome('refused');
      else if (attempt.status === 'cancelled') setOutcome('cancelled');
    });
    const timer = setTimeout(() => {
      setOutcome('timeout');
      retry?.();
    }, AUTOMATIC_RECOVERY_BUDGET_MS);
    return () => { stop(); clearTimeout(timer); };
  }, [projectId, versionId, outcome, retry]);

  const onUpdateResults = useCallback(() => {
    if (!projectId || !versionId || loading || outcome === 'pending') return;
    if (!designChanged || !canWrite) {
      setOutcome('checked');
      retry?.();
      return;
    }
    if (calculating) return;
    const publish = readEngineeringPublishTrigger(projectId, versionId);
    if (publish?.() !== true) {
      if (bass?.scopeId !== projectId || bass.versionId !== versionId || !bass.canCalculate || typeof bass.onCalculate !== 'function') {
        setOutcome('refused');
        return;
      }
      if (bass.onCalculate({ assessmentOnly: true }) === false) {
        setOutcome('refused');
        return;
      }
    }

    setOutcome('pending');
  }, [projectId, versionId, loading, outcome, designChanged, canWrite, calculating, retry, bass]);

  const notice = resolveResultsNotice({
    loading, checkedOnce: checked, verificationError, designChanged, outcome,
    recovery: outcome && outcome !== 'pending' ? 'exhausted' : 'working',
    currentIssue: !!workflowStatus?.currentIssueFingerprint,
    calculating: calculating || outcome === 'pending',
  });
  return { notice, onUpdateResults };
}

export default useResultsRecovery;
