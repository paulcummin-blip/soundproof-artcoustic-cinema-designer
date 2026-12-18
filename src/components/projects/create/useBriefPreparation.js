import { useState, useRef, useCallback, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { createPreparationRunner } from '@/components/projects/create/preparationRunner';

const CORRESPONDENCE_LIMIT = 60000;

/**
 * "Create Brief with ADI". Preparing a brief sends the pasted text to ADI and
 * returns suggestions for the form; it creates no project, writes nothing to the
 * database and consumes no project credit. On any failure the entered text stays
 * exactly as it was.
 *
 * The answer is applied against the form as it is when it arrives, and a response
 * that is superseded, or that arrives after the dialog was closed or reopened, is
 * discarded (see preparationRunner). `cancel()` is called when a creation session ends.
 */
export function useBriefPreparation({ correspondence, summary, form, sources, onSummary, onFormPatch, onSources, onEvidence }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [prepared, setPrepared] = useState(false);

  const latest = useRef({ summary, form, sources });
  latest.current = { summary, form, sources };
  const sinkRef = useRef({});
  sinkRef.current = { summary: onSummary, formPatch: onFormPatch, sources: onSources, evidence: onEvidence };

  const runnerRef = useRef(null);
  if (!runnerRef.current) {
    runnerRef.current = createPreparationRunner({
      invoke: async (payload) => (await base44.functions.invoke('manageClientBrief', payload)).data,
      getLatest: () => latest.current,
      sinks: {
        summary: (fn) => sinkRef.current.summary(fn),
        formPatch: (patch) => sinkRef.current.formPatch(patch),
        sources: (next) => sinkRef.current.sources(next),
        evidence: (fn) => sinkRef.current.evidence(fn),
      },
    });
  }

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; runnerRef.current.cancel(); };
  }, []);

  const cancel = useCallback(() => {
    runnerRef.current.cancel();
    setBusy(false);
    setError('');
    setResult(null);
    setPrepared(false);
  }, []);

  const prepare = async () => {
    const text = correspondence.trim();
    if (!text || busy) return false;
    if (text.length > CORRESPONDENCE_LIMIT) {
      setError('This is more than ADI can read in one go. Split it into smaller parts, or write the brief manually.');
      return false;
    }
    setBusy(true);
    setError('');
    const outcome = await runnerRef.current.prepare(text);
    // A superseded or cancelled request leaves the dialog exactly as the dealer has it.
    if (outcome.status === 'STALE' || !alive.current) return false;
    setBusy(false);
    if (outcome.status === 'FAILED') {
      setError('ADI could not prepare the brief this time. Your correspondence is still here. Try again, or write the brief manually.');
      return false;
    }
    setResult(outcome.result);
    setPrepared(true);
    return true;
  };

  return { busy, error, result, prepared, prepare, cancel, clearError: () => setError(''), markPrepared: () => setPrepared(true) };
}