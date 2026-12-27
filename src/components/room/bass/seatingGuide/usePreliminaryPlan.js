import { useEffect, useRef, useState } from 'react';
import { resolveSeatPriority } from '@/components/utils/seatPriorityAuthority';
import { resolveEffectiveViewableDimsM } from '@/components/models/screen/resolveEffectiveScreen';
import { canPlanBass, listenerPosition } from '@/components/room/bass/seatingGuide/guideInputs';

// Only committed listener geometry enters Stage 1. Drafts are checked directly
// against the current field. Never dispatch a Bass Designer Apply or cache write.
export default function usePreliminaryPlan(enabled, state, shared, seats, screen) {
  const active = enabled && canPlanBass(state);
  const scope = active ? JSON.stringify([shared?.scopeId, state.activeVersionId]) : null;
  const [choice, setChoice] = useState(null);
  const quantity = choice?.scope === scope ? choice.quantity : 2;
  const [answer,setAnswer] = useState(null);
  const cache = useRef(new Map());
  const {normalizedPhysicsOptions:physicsOptions, rspPosition} = shared?.authoritative || {};
  const {widthM, lengthM, heightM} = state?.roomDims || {};
  const ready = active && physicsOptions && rspPosition && seats?.length &&
    [widthM,lengthM,heightM,rspPosition.y].every(n=>Number.isFinite(n) && n>0);
  const key = ready ? JSON.stringify({scope, quantity, physicsOptions, rspPosition,
    roomDims:{widthM,lengthM,heightM}, screenWidthM:resolveEffectiveViewableDimsM(screen).widthM,
    seatingPositions:seats.map(s=>({id:s.id,...listenerPosition(s),priority:resolveSeatPriority(s)}))}) : null;

  useEffect(()=>{
    cache.current.clear();
    if (!scope) { setChoice(null); setAnswer(null); }
  },[scope]);
  useEffect(()=>{
    if (!key) return;
    if (cache.current.has(key)) { setAnswer({key,sources:cache.current.get(key)}); return; }
    let job;
    const timer = setTimeout(()=>{
      job = new Worker(new URL('./preliminary.worker.js', import.meta.url), {type:'module'});
      job.onmessage = ({data:sources}) => {
        if (sources) {
          if (cache.current.size >= 3) cache.current.delete(cache.current.keys().next().value);
          cache.current.set(key,sources);
        }
        setAnswer({key,sources}); job.terminate();
      };
      job.onerror = () => { setAnswer({key,sources:null}); job.terminate(); };
      const input = JSON.parse(key);
      delete input.scope;
      job.postMessage(input);
    },100);
    return ()=>{ clearTimeout(timer); if (job) { job.onmessage = job.onerror = null; job.terminate(); } };
  },[key]);
  if (!active) return null;
  return {quantity, onChange:q=>setChoice({scope,quantity:q}), sources:key && answer?.key===key ? answer.sources : null,
    loading:Boolean(key && answer?.key!==key)};
}