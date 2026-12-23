import { useCallback, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { reportClientFailure } from '@/components/systemHealth/clientExperienceMonitor';
import { commercialPoll } from './commercialPoll.js';

export function useCommercialPoll(name, projects, setState, loading, config) {
  const poll = useRef(null);
  useEffect(() => {
    const instance = commercialPoll({
      projects, loading, valid: config.valid,
      apply: data => setState(config.map(data)),
      clear: () => setState(config.empty),
      read: (background, retry) => background || retry
        ? base44.functions.invokeDisplayPoll(name, retry)
        : base44.functions.invoke(name, {}),
      report: detail => reportClientFailure({ code: 'DATA_REQUEST_FAILED', operation: 'function:' + name, detail })
    });
    poll.current = instance;
    return () => { instance.stop(); poll.current = null; };
  }, [name, projects, setState, loading, config]);
  return useCallback(() => poll.current?.refresh(), []);
}
