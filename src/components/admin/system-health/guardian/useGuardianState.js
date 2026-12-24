import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';

/** One controlled call. The backend decides everything; this only carries the
 *  fixed action name and its scalar fields. */
export async function guardianCall(action, payload = {}) {
  const response = await base44.functions.invoke('manageGuardian', { action, ...payload });
  return response?.data ?? response;
}

export function guardianErrorText(error) {
  return error?.response?.data?.error || error?.data?.error || error?.message || 'Guardian request failed.';
}

export function guardianErrorCode(error) {
  return error?.response?.data?.code || error?.data?.code || null;
}

export default function useGuardianState(days) {
  const [status, setStatus] = useState(null);
  const [briefing, setBriefing] = useState(null);
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const mounted = useRef(true);

  useEffect(() => () => { mounted.current = false; }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextStatus, nextBriefing, nextSummary, nextHistory] = await Promise.all([
        guardianCall('status'),
        // Shown as unreadable on its own; it never hides the controls or the history.
        guardianCall('briefing').catch(() => null),
        guardianCall('summary', { days }),
        guardianCall('history', { days }),
      ]);
      if (!mounted.current) return;
      setStatus(nextStatus);
      setBriefing(nextBriefing);
      setSummary(nextSummary);
      setHistory(nextHistory);
    } catch (err) {
      if (mounted.current) setError(guardianErrorText(err));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);

  const act = useCallback(async (action, payload) => {
    setBusy(true);
    setError(null);
    try {
      await guardianCall(action, payload);
      await load();
      return true;
    } catch (err) {
      if (mounted.current) setError(guardianErrorText(err));
      return false;
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [load]);

  return {
    status,
    briefing,
    summary,
    history,
    loading,
    busy,
    error,
    reload: load,
    pause: (reason) => act('pause', { reason }),
    resume: (reason) => act('resume', { reason }),
    review: (payload) => act('review', payload),
  };
}