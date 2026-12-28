import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { availableLayouts, matchesLayout } from '@/components/room/bass/seatingGuide/layoutSelection';
import { useOptionalSharedBassResults } from '@/components/room/bass/bassResultsStore';
import { resolveSeatPriority } from '@/components/utils/seatPriorityAuthority';
import { resolveEffectiveViewableDimsM } from '@/components/models/screen/resolveEffectiveScreen';
import { canPlanBass, guideInputs, listenerPosition } from '@/components/room/bass/seatingGuide/guideInputs';
import { publishGuideLayouts, useGuideSettings } from '@/components/room/bass/seatingGuide/guideStore';
import { PLAN_VERSION, getPlan, planVersion, requestPlans, subscribePlans } from '@/components/room/bass/seatingGuide/planService';
import { checkSeats, fieldFailed, fieldVersion, getField, getSeatDepth, subscribeFields, wantFields } from '@/components/room/bass/seatingGuide/fieldService';
import { installedBottomHeights } from '@/components/utils/subwooferMounting';

const QUANTITIES = [2, 1, 4];

// Only committed listener geometry enters the arrangement search. Drafts are
// checked directly against the current field. Seats are only ever read.
export default function useBassSeatingGuide(enabled, state, seats, range, movingSub, committedSeats, screen) {
  const shared = useOptionalSharedBassResults();
  const [{quantity, picks}, update] = useGuideSettings();
  useSyncExternalStore(subscribePlans, planVersion, planVersion);
  useSyncExternalStore(subscribeFields, fieldVersion, fieldVersion);

  const preliminary = enabled && canPlanBass(state);
  const {normalizedPhysicsOptions: physicsOptions, rspPosition} = shared?.authoritative || {};
  const {widthM, lengthM, heightM} = state?.roomDims || {};
  const ready = preliminary && physicsOptions && rspPosition && committedSeats?.length &&
    [widthM, lengthM, heightM, rspPosition.y].every(n => Number.isFinite(n) && n > 0);
  const room = ready ? {widthM, lengthM, heightM, bottomHeights:
    installedBottomHeights(state.subwooferInstances)} : null;
  const screenWidthM = ready ? resolveEffectiveViewableDimsM(screen).widthM : null;
  const scope = ready ? JSON.stringify([shared?.scopeId, state.activeVersionId]) : null;
  const base = ready ? JSON.stringify({version: PLAN_VERSION, scope, physicsOptions, rspPosition,
    roomDims: room, screenWidthM, seatingPositions: committedSeats.map(s =>
      ({id: s.id, ...listenerPosition(s), priority: resolveSeatPriority(s)}))}) : null;

  // The starting selection is the recommendation. A chosen layout is ranked on its
  // own only where it differs, and ignored once the room no longer supports it.
  const options = useMemo(() => base ? availableLayouts({...room, screenWidthM}, quantity) : [], [base, quantity]);
  const recommended = base ? getPlan(base, quantity) : undefined;
  const saved = picks?.[quantity];
  const pick = saved && options.some(option => matchesLayout(option, saved)) ? saved : null;
  const job = !pick || (recommended && matchesLayout(recommended.layout, pick))
    ? quantity : `${quantity}|${pick.location || ''}|${pick.front || ''}|${pick.rear || ''}`;
  const plan = base ? getPlan(base, job) : undefined;
  // Four are always two front and two rear; a recommendation of another shape highlights nothing.
  const shownLayout = quantity === 4 && plan?.layout?.location !== 'both' ? null : plan?.layout;
  const layouts = enabled && base ? JSON.stringify({quantity, options, current: {
    location: quantity === 4 ? 'both' : pick?.location || shownLayout?.location || null,
    front: pick?.front || shownLayout?.front || null,
    rear: pick?.rear || shownLayout?.rear || null}}) : null;
  useEffect(() => { publishGuideLayouts(layouts); }, [layouts]);
  useEffect(() => () => publishGuideLayouts(null), []);
  const setupKey = sources => {
    if (!enabled || !state?.roomDims) return null;
    const setup = guideInputs(state, shared?.authoritative, state.roomDims, seats || [], sources);
    return setup ? JSON.stringify(setup) : null;
  };
  const key = preliminary ? (plan?.sources ? setupKey(plan.sources) : null) : setupKey();
  const current = key ? getField(key) : null;
  // The selected quantity goes first: the others' searches and fields wait for it.
  const settled = plan === null || Boolean(current?.complete || (key && fieldFailed(key)));
  useEffect(() => {
    if (!base) return;
    const timer = setTimeout(() => requestPlans(base, job, settled), 100);
    return () => clearTimeout(timer);
  }, [base, job, settled]);
  const others = base && settled ? QUANTITIES.filter(q => q !== quantity)
    .map(q => getPlan(base, q)?.sources).filter(Boolean).map(setupKey).filter(Boolean) : [];
  const wantedKey = enabled ? JSON.stringify([key, ...others].filter(Boolean)) : null;
  useEffect(() => { if (wantedKey) wantFields(JSON.parse(wantedKey)); }, [wantedKey]);

  // While seats or applied tuning are reassessed, the previous result for the same
  // room and cabinets stays, visibly updating. Markers and field belong together.
  const cabinets = preliminary ? (base ? [quantity, screenWidthM] : null)
    : state?.subwooferInstances?.map(({id, model, enabled: on, position, bottomHeightM, orientation}) =>
      [id, model, on, position, bottomHeightM, orientation]);
  const identity = cabinets ? JSON.stringify([shared?.scopeId, state.activeVersionId,
    state.roomDims, physicsOptions, cabinets]) : null;
  const shown = useRef(null);
  if (current && identity) shown.current = {identity, key, field: current, sources: plan?.sources};
  const planning = Boolean(base) && plan === undefined;
  const unavailable = !planning && (!key || fieldFailed(key));
  const previous = identity && shown.current?.identity === identity ? shown.current : null;
  const stale = !current && !unavailable && previous !== null;

  // Seats are checked at their own ear height against what is on screen.
  const feedbackKey = enabled ? (stale ? previous.key : key) : null;
  const positions = feedbackKey ? (seats || []).map(listenerPosition) : [];
  const seatKey = JSON.stringify(positions);
  useEffect(() => { if (feedbackKey) checkSeats(feedbackKey, JSON.parse(seatKey)); }, [feedbackKey, seatKey]);
  const known = useRef({identity: null, seats: new Map()});
  if (known.current.identity !== identity) known.current = {identity, seats: new Map()};

  if (!enabled) return null;
  const selector = preliminary ? {quantity, onChange: q => update({quantity: q})} : null;
  if (movingSub) return {selector, loading: true};
  const band = range === 'focus' ? 'focus' : 'standard';
  const exact = positions.map(p => getSeatDepth(feedbackKey, p));
  exact.forEach((depth, i) => { if (depth) known.current.seats.set(seats[i].id, depth); });
  // A moving seat keeps its last result until the check at its new position returns.
  const depths = feedbackKey ? exact.map((depth, i) =>
    (depth ?? known.current.seats.get(seats[i].id))?.[band] ?? null) : undefined;
  return {
    selector,
    unavailable,
    stale,
    field: unavailable ? null : (stale ? previous.field : current)?.[band] ?? null,
    sources: preliminary && !unavailable ? (stale ? previous.sources : plan?.sources) ?? null : null,
    depths,
    loading: !unavailable && (planning || !current?.complete || exact.some(depth => !depth)),
  };
}