import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useOptionalSharedBassResults } from '@/components/room/bass/bassResultsStore';
import { resolveSeatPriority } from '@/components/utils/seatPriorityAuthority';
import { resolveEffectiveViewableDimsM } from '@/components/models/screen/resolveEffectiveScreen';
import { canPlanBass, guideInputs, listenerPosition } from '@/components/room/bass/seatingGuide/guideInputs';
import { useGuideSettings } from '@/components/room/bass/seatingGuide/guideStore';
import { PLAN_VERSION, getPlan, planVersion, requestPlans, subscribePlans } from '@/components/room/bass/seatingGuide/planService';
import { checkSeats, fieldFailed, fieldVersion, getField, getSeatDepth, subscribeFields, wantFields } from '@/components/room/bass/seatingGuide/fieldService';

const QUANTITIES = [2, 1, 4];

// Only committed listener geometry enters the arrangement search. Drafts are
// checked directly against the current field. Seats are only ever read.
export default function useBassSeatingGuide(enabled, state, seats, range, movingSub, committedSeats, screen) {
  const shared = useOptionalSharedBassResults();
  const [{quantity}, update] = useGuideSettings();
  useSyncExternalStore(subscribePlans, planVersion, planVersion);
  useSyncExternalStore(subscribeFields, fieldVersion, fieldVersion);

  const preliminary = enabled && canPlanBass(state);
  const {normalizedPhysicsOptions: physicsOptions, rspPosition} = shared?.authoritative || {};
  const {widthM, lengthM, heightM} = state?.roomDims || {};
  const ready = preliminary && physicsOptions && rspPosition && committedSeats?.length &&
    [widthM, lengthM, heightM, rspPosition.y].every(n => Number.isFinite(n) && n > 0);
  const room = ready ? {widthM, lengthM, heightM} : null;
  const screenWidthM = ready ? resolveEffectiveViewableDimsM(screen).widthM : null;
  const scope = ready ? JSON.stringify([shared?.scopeId, state.activeVersionId]) : null;
  const base = ready ? JSON.stringify({version: PLAN_VERSION, scope, physicsOptions, rspPosition,
    roomDims: room, screenWidthM, seatingPositions: committedSeats.map(s =>
      ({id: s.id, ...listenerPosition(s), priority: resolveSeatPriority(s)}))}) : null;

  useEffect(() => {
    if (!base) return;
    const timer = setTimeout(() => requestPlans(base, quantity), 100);
    return () => clearTimeout(timer);
  }, [base, quantity]);

  const plan = base ? getPlan(base, quantity) : undefined;
  const setupKey = sources => {
    if (!enabled || !state?.roomDims) return null;
    const setup = guideInputs(state, shared?.authoritative, state.roomDims, seats || [], sources);
    return setup ? JSON.stringify(setup) : null;
  };
  const key = preliminary ? (plan?.sources ? setupKey(plan.sources) : null) : setupKey();
  // The other quantities' fields are prepared behind the one on screen.
  const others = base ? QUANTITIES.filter(q => q !== quantity)
    .map(q => getPlan(base, q)?.sources).filter(Boolean).map(setupKey).filter(Boolean) : [];
  const wantedKey = enabled ? JSON.stringify([key, ...others].filter(Boolean)) : null;
  useEffect(() => { if (wantedKey) wantFields(JSON.parse(wantedKey)); }, [wantedKey]);

  const positions = key ? (seats || []).map(listenerPosition) : [];
  const seatKey = JSON.stringify(positions);
  useEffect(() => { if (key) checkSeats(key, JSON.parse(seatKey)); }, [key, seatKey]);

  // After a committed move the previous arrangement stays, visibly updating,
  // until the new one has a field. Markers and field always belong together.
  const identity = preliminary && base
    ? JSON.stringify([scope, quantity, room, screenWidthM, physicsOptions]) : null;
  const band = range === 'focus' ? 'focus' : 'standard';
  const current = key ? getField(key) : null;
  const shown = useRef(null);
  if (current && identity) shown.current = {identity, field: current, sources: plan.sources};

  if (!enabled) return null;
  const selector = preliminary ? {quantity, onChange: q => update({quantity: q})} : null;
  if (movingSub) return {selector, loading: true};
  const planning = Boolean(base) && plan === undefined;
  const unavailable = !planning && (!key || fieldFailed(key));
  const stale = !current && !unavailable && identity !== null && shown.current?.identity === identity;
  const visible = stale ? shown.current.field : current;
  const depths = key ? positions.map(p => getSeatDepth(key, p)?.[band] ?? null) : undefined;
  return {
    selector,
    unavailable,
    stale,
    field: unavailable ? null : visible?.[band] ?? null,
    sources: preliminary && !unavailable ? (stale ? shown.current.sources : plan?.sources ?? null) : null,
    depths,
    loading: !unavailable && (planning || !current?.complete || depths.includes(null)),
  };
}