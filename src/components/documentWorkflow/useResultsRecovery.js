/**
 * useResultsRecovery
 * ------------------
 * Quiet, bounded recovery for the documents' source results, plus the ONE
 * working "Update results" action for the case it cannot finish by itself.
 *
 * It owns no engineering rule and publishes nothing itself. It only asks the
 * existing publication action (registered by useEngineeringPublicationEffect)
 * to run, and the existing bass owner to reassess, through the same gates a
 * manual action already uses:
 *
 *   · the saved engineering reference is behind the design (designChanged):
 *     one passive publication request. The publication gate decides; a
 *     verified publication is never replaced by a passive request;
 *   · a temporary read failure: a bounded number of quiet re-reads, no write;
 *   · a read-only collaborator (canWrite false) never triggers a write.
 *
 * While this is within its budget the dealer sees Updating results… or
 * Checking results…, never a warning. Only when it is genuinely exhausted does
 * the notice become "Results need updating." with a button that works.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { readEngineeringPublishTrigger } from '@/components/engineering/engineeringPublishTrigger';
import { useOptionalSharedBassResults } from '@/components/room/bass/bassResultsStore';
import {
  AUTOMATIC_RECOVERY_BUDGET_MS,
  nextVerificationRetryDelay,
  resolveResultsNotice,
} from './resultsNotice';

export function useResultsRecovery({ projectId = null, versionId = null, workflowStatus = {}, canWrite = true } = {}) {
  const { loading = false, verificationError = null, designChanged = false, retry = null, checked = false } = workflowStatus || {};
  const bass = useOptionalSharedBassResults();
  const calculating = bass?.calculationInProgress === true;
  const [phase, setPhase] = useState('idle');
  const [attempt, setAttempt] = useState(0);
  const memory = useRef({ scope: null, retries: 0, nudged: null });
  const scope = `${projectId}::${versionId}`;
  const failing = !loading && !!verificationError;

  useEffect(() => {
    if (memory.current.scope !== scope) memory.current = { scope, retries: 0, nudged: null };
    // Verified and quiet again: the next problem starts with a fresh budget.
    if (!loading && !verificationError) {
      memory.current = { scope, retries: 0, nudged: null };
      setPhase('idle');
    }
  }, [scope, loading, verificationError]);

  useEffect(() => {
    if (!failing || !projectId || !versionId) return undefined;
    if (phase !== 'exhausted') setPhase('working');
    // A genuine reassessment is progress, not a stall: the budget waits for it.
    if (calculating) return undefined;
    let timer = null;
    if (designChanged) {
      if (canWrite && memory.current.nudged !== attempt + scope) {
        memory.current.nudged = attempt + scope;
        readEngineeringPublishTrigger(projectId, versionId)?.({ passive: true });
      }
      timer = setTimeout(() => setPhase('exhausted'), AUTOMATIC_RECOVERY_BUDGET_MS);
    } else {
      const delay = nextVerificationRetryDelay(memory.current.retries);
      if (delay === null || typeof retry !== 'function') {
        setPhase('exhausted');
      } else {
        timer = setTimeout(() => { memory.current.retries += 1; retry(); }, delay);
      }
    }
    return () => { if (timer) clearTimeout(timer); };
  }, [failing, designChanged, verificationError, scope, canWrite, calculating, attempt, retry, projectId, versionId]);

  // The working action: an explicit publication request, a reassessment when the
  // publisher cannot act yet, and a fresh read. Nothing here bypasses a gate.
  const onUpdateResults = useCallback(() => {
    if (!projectId || !versionId) return;
    memory.current = { scope, retries: 0, nudged: null };
    setPhase('working');
    setAttempt((value) => value + 1);
    const publish = canWrite ? readEngineeringPublishTrigger(projectId, versionId) : null;
    const accepted = typeof publish === 'function' ? publish() !== false : false;
    if (!accepted && canWrite && bass?.canCalculate && !bass.calculationInProgress && typeof bass.onCalculate === 'function') {
      bass.onCalculate({ assessmentOnly: true });
    }
    if (typeof retry === 'function') retry();
  }, [projectId, versionId, scope, canWrite, bass, retry]);

  const notice = resolveResultsNotice({
    loading,
    checkedOnce: checked,
    verificationError,
    designChanged,
    recovery: phase,
    currentIssue: !!workflowStatus?.currentIssueFingerprint,
    calculating: calculating && failing,
  });
  return { notice, onUpdateResults };
}

export default useResultsRecovery;