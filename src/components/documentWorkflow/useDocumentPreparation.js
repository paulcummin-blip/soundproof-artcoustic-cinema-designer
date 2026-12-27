import {useEffect, useRef, useState} from 'react';
import {readEngineeringPublishTrigger} from '@/components/engineering/engineeringPublishTrigger';
import {readPublicationAttempt} from '@/components/engineering/publicationAcknowledgementStore';
import {useOptionalSharedBassResults} from '@/components/room/bass/bassResultsStore';
import {WORKFLOW_STATE} from './documentWorkflowStatus';

const waiting = 'Checking the latest design…';
const timeout = 'The update is taking longer than expected. Check the saved results before trying again.';
const readError = 'We couldn’t check the saved design. Check your connection and try again.';

// A click is permission to prepare just the named document on this version.
// Neither a timer nor a successful save can authorise generation. Both the
// report verdict and the refreshed document list must agree first.
export function useDocumentPreparation({projectId, versionId, disabled, workflowStatus: flow, creation, report, speakers}) {
  const shared = useOptionalSharedBassResults();
  const bass = shared?.scopeId === projectId && shared?.versionId === versionId ? shared : null;
  const scope = JSON.stringify([projectId,versionId]);
  const {assessment: source,publicationStatus: status} = creation;
  const [job,setJob] = useState(null);
  const [error,setError] = useState(null);
  const lock = useRef(null);
  const blocked = creation.status === 'blocked' && creation.assessmentBlocked;
  const canPrepare = !!(projectId && versionId && !disabled && source?.active && !bass?.editingBlocked &&
    blocked && flow.currentIssueFingerprint && !flow.verificationError && !flow.loading);
  const active = job?.scope === scope ? job : null;
  function stop(message) {
    lock.current = null;
    setJob(null);
    setError(message ? {scope,message} : null);
  }
  function start(type) {
    if (!canPrepare || lock.current) return;
    const request = {scope,type,phase:'check'};
    lock.current = request;
    setError(null);
    setJob(request);
  }
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(()=>stop(timeout),90000);
    return ()=>clearTimeout(timer);
  },[job?.scope,job?.type]);
  useEffect(() => {
    if (!job || lock.current !== job) return;
    if (!active || disabled || !source?.active || bass?.editingBlocked) return stop();
    if (flow.loading || creation.status === 'calculating') return;
    if (flow.verificationError || !flow.currentIssueFingerprint) return stop();
    const doc = job.type === 'report' ? flow.technicalReport : flow.speakerDesign;
    if (doc.state !== WORKFLOW_STATE.OUTDATED) return stop();
    const advance = phase => {
      lock.current = {...job,phase};
      setJob(lock.current);
    };
    const recheck = phase => {
      advance(phase);
      source.retry();
      flow.retry();
    };
    const attempt = readPublicationAttempt(projectId,versionId)?.status || status;
    const busy = bass?.calculationInProgress || ['queued','publishing'].includes(attempt);
    if (busy) return;
    if (creation.canCreate && !source.readFailed && source.fingerprint === flow.currentIssueFingerprint) {
      stop();
      if (job.type === 'report') void report();
      else speakers(true);
      return;
    }
    if (!blocked && !creation.canCreate) return stop();
    if (source.readFailed || creation.canCreate || (!source.changed && job.phase === 'check')) {
      if (job.phase === 'check') return recheck('recheck');
      if (source.readFailed || creation.canCreate) return stop(readError);
    }
    const issue = creation.issue;
    const help = issue && issue.key !== 'assessment'
      ? issue.label + ' · ' + issue.reason
      : 'Check Bass Performance and Live RP22 Analysis, then try again.';
    if (job.phase === 'save') {
      if (attempt === 'failed') return stop('The results couldn’t be saved. Check your connection and try again.');
      if (attempt === 'cancelled' || attempt === 'not_ready') return stop(help);
      if (attempt === 'acknowledged') return recheck('confirm');
      return;
    }
    if (job.phase === 'confirm') return stop(help);
    if (job.phase === 'calculate' && !bass?.hasCurrentResult) {
      if (bass?.detailedError) return stop(help);
      return;
    }
    // Reuse the System Designer's guarded assessment and save paths.
    const calculate = () => {
      if (job.phase === 'calculate' || !bass?.canCalculate || !bass.onCalculate || bass.hasCurrentResult) return stop(help);
      const result = bass.onCalculate({assessmentOnly:true});
      if (result === false || result?.action === 'blocked') return stop(help);
      advance('calculate');
    };
    if (source.needsBass && bass && !bass.hasCurrentResult) return calculate();
    const save = readEngineeringPublishTrigger(projectId,versionId);
    if (!save) return stop('The designer is still loading. Try the update again once the room is visible.');
    if (save() === true) advance('save');
    else calculate();
  });
  const message = active ? (bass?.calculationInProgress || active.phase === 'calculate'
    ? 'Updating the bass assessment…' : active.phase === 'save' ? 'Saving the latest results…' : waiting)
    : error?.scope === scope && blocked ? error.message : null;
  const unavailable = !blocked ? null : disabled || bass?.editingBlocked
    ? 'You need editing access to update documents.'
    : !source?.active ? 'Waiting for the selected design to load…' : null;
  return {canPrepare, pending:!!active, message, unavailable, start, cancel:()=>stop()};
}
