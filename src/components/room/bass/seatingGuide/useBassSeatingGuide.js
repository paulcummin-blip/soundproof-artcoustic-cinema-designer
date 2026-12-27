import { useEffect, useRef, useState } from 'react';
import { useOptionalSharedBassResults } from '@/components/room/bass/bassResultsStore';
import { guideInputs, listenerPosition } from '@/components/room/bass/seatingGuide/guideInputs';

import usePreliminaryPlan from '@/components/room/bass/seatingGuide/usePreliminaryPlan';

export default function useBassSeatingGuide(enabled, state, seats, range, movingSub, committedSeats, screen) {
  const shared = useOptionalSharedBassResults();
  const plan = usePreliminaryPlan(enabled, state, shared, committedSeats, screen);
  const setup = enabled && (!plan || plan.sources) && state?.roomDims &&
    guideInputs(state, shared?.authoritative, state.roomDims, seats || [], plan?.sources);
  const key = setup ? JSON.stringify(setup) : null;
  const seatKey = key && JSON.stringify((seats || []).map(listenerPosition));
  const worker = useRef(null);
  const currentSeats = useRef(seatKey);
  currentSeats.current = seatKey;
  const [map, setMap] = useState(null);
  const [checks, setChecks] = useState(null);
  const [failed, setFailed] = useState(null);
  const cached = useRef(new Map());
  const sent = useRef(null);

  useEffect(() => {
    if (!key) return;
    setFailed(null);
    const previous = cached.current.get(key);
    if (previous) setMap(previous);
    const job = new Worker(new URL('./guide.worker.js', import.meta.url), {type:'module'});
    worker.current = job;
    job.onmessage = ({data}) => {
      if (job !== worker.current) return;
      if (data.field) {
        const next = {key, ...data.field};
        if (next.complete) {
          if (cached.current.size >= 3) cached.current.delete(cached.current.keys().next().value);
          cached.current.set(key, next);
        }
        setMap(next);
      } else setChecks({key, ...data});
    };
    job.onerror = () => { if (worker.current === job) setFailed(key); };
    sent.current = currentSeats.current;
    job.postMessage({setup: JSON.parse(key), cached: !!previous, seatKey: sent.current});
    return () => { worker.current = null; job.terminate(); };
  }, [key]);

  useEffect(() => {
    // The worker coalesces incoming listeners between batches. Never wait for
    // the pointer to stop moving before checking the latest draft.
    if (!key || sent.current === seatKey) return;
    sent.current = seatKey;
    worker.current?.postMessage({seatKey});
  }, [key, seatKey]);

  if (!enabled) return null;
  if (plan?.loading) return {plan, loading:true};
  if (!key || key === failed) return {plan, unavailable:true};
  if (movingSub) return {loading:true};
  const band = range === 'focus' ? 'focus' : 'standard';
  const field = map?.key === key ? map[band] : null;
  const current = checks?.key === key ? checks : null;
  const ready = current?.seatKey === seatKey;
  const previous = current && !ready ? JSON.parse(current.seatKey) : null;
  const depths = current?.depths.map((pair,i) => {
    if (!ready) {
      const p = seats[i] && listenerPosition(seats[i]);
      if (!p || p.x !== previous[i].x || p.y !== previous[i].y || p.z !== previous[i].z) return null;
    }
    return pair[band];
  });
  return {plan, field, depths, loading: !field || !map.complete || !ready};
}