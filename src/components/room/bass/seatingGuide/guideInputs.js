import { bassInputAdapter } from '@/components/utils/subwooferInstanceMigration';
import { hasDrawableSubwooferModel } from '@/components/utils/subwooferDrawingAuthority';

export function listenerPosition(seat) {
  return {
    x: Number(seat.x ?? seat.position?.x), y: Number(seat.y ?? seat.position?.y),
    z: Number(seat.z ?? seat.earHeightM ?? seat.position?.z ?? 1.2),
  };
}

// Empty or model-free placeholders only. Loading, invalid and partially specified
// designs must not silently substitute a preliminary system for real cabinets.
export function canPlanBass(state) {
  return state?.isProjectHydrationReady === true && state.subwooferInstancesStatus === 'valid'
    && Array.isArray(state.subwooferInstances)
    && !state.subwooferInstances.some(s => s?.enabled !== false && (s?.model || s?.modelKey));
}

// Never key the field on seat XY, seat priority, the RSP, view state, the
// selected band or any assessment/publication identity. Row 1 sets the plane.
export function guideInputs(state, authority, dimensions, seats, preliminarySources = null) {
  const physicsOptions = authority?.normalizedPhysicsOptions;
  if (!physicsOptions || state?.subwooferInstancesStatus !== 'valid') return null;
  const {widthM, lengthM, heightM} = dimensions;
  const first = seats.find(s => Number(s.rowNumber) === 1) ?? seats[0];
  const z = first ? listenerPosition(first).z : state.rowEarHeights?.[0] ?? 1.2;
  if (![widthM, lengthM, heightM, z].every(n => Number.isFinite(n) && n > 0) || z > heightM) return null;
  if (preliminarySources?.length && canPlanBass(state)) {
    return {roomDims:{widthM, lengthM, heightM}, z, physicsOptions, subsForSimulation:preliminarySources};
  }
  const installed = bassInputAdapter(state.subwooferInstances, {
    frontOrientation: state.frontSubsCfg?.orientation,
    rearOrientation: state.rearSubsCfg?.orientation,
  });
  // A not-yet-specified cabinet has no known acoustic centre height.
  if (!installed.length || installed.some(s => !hasDrawableSubwooferModel(s.model, s.orientation))) return null;
  // All enabled instances, including asymmetric and side placements. Applied
  // ADI delays are absolute; ordinary sources take the live alignment once.
  const subsForSimulation = installed.map(({id, x, y, z, tuning, tuningSource}) => ({
    id, x, y, z, tuning: {
      ...tuning, polarity: tuning.polarity === -1 || Number(tuning.polarity) === 180 ? 180 : 0, delayMs: Number(tuning.delayMs) + (tuningSource === 'v2-optimised'
        ? 0 : authority.autoAlignDelays?.[id] ?? 0),
    },
  }));
  if (subsForSimulation.some(s => ![s.x, s.y, s.z, ...Object.values(s.tuning)].every(Number.isFinite))) return null;
  return {roomDims:{widthM, lengthM, heightM}, z, physicsOptions, subsForSimulation};
}