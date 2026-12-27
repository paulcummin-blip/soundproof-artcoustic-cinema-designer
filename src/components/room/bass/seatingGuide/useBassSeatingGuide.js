import { useEffect, useRef, useState } from 'react';
import { useOptionalSharedBassResults } from '@/components/room/bass/bassResultsStore';
import { guideInputs, listenerPosition } from '@/components/room/bass/seatingGuide/guideInputs';

export default function useBassSeatingGuide(enabled, state, seats, range, movingSub) {
  const authority = useOptionalSharedBassResults()?.authoritative;
  const setup = enabled && state?.roomDims && guideInputs(state, authority, state.roomDims, seats || []);
  const key = setup ? JSON.stringify(setup) : null;
  const seatKey = key && JSON.stringify((seats || []).map(listenerPosition));
  const worker = useRef(null);
  const currentSeats = useRef(seatKey);
  currentSeats.current = seatKey;
  const [map, setMap] = useState(null);
  const [checks, setChecks] = useState(null);
  const [failed, setFailed] = useState(null);
  const cached = useRef(null);

  useEffect(() => {
    if (!key) return;
    setFailed(null);
    const job = new Worker(new URL('./guide.worker.js', import.meta.url), {type:'module'});
    worker.current = job;
    job.onmessage = ({data}) => {
      if (job !== worker.current) return;
      if (data.field) {
        cached.current = data.field.complete ? key : null;
        setMap({key, ...data.field});
      } else setChecks({key, ...data});
    };
    job.onerror = () => { if (worker.current === job) setFailed(key); };
    job.postMessage({setup: JSON.parse(key), cached: cached.current === key, seatKey: currentSeats.current});
    return () => { worker.current = null; job.terminate(); };
  }, [key]);

  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => worker.current?.postMessage({seatKey}), 60);
    return () => clearTimeout(timer);
  }, [key, seatKey]);

  if (!enabled) return null;
  if (!key || key === failed) return {unavailable:true};
  if (movingSub) return {loading:true};
  const band = range === 'focus' ? 'focus' : 'standard';
  const field = map?.key === key ? map[band] : null;
  const depths = checks?.key === key && checks.seatKey === seatKey ? checks.depths.map(pair => pair[band]) : null;
  return {field, depths, loading: !field || !map.complete || !depths};
}