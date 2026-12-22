// Presentation-only repair for older sub-only results. Never replace an
// official metric, rerun optimisation or write to the saved calculation.
import { buildAuthoritativeAutoAlignDelays, buildAuthoritativeBassSources,
  buildAuthoritativeResponseCurves, simulateAuthoritativeBassResponse } from './useAuthoritativeBassResponse';
import { deriveCentreZ } from '../../utils/subwooferInstanceMigration';
import { buildAuthoritativeRspPosition } from './authoritativeRspPosition';
import { BASS_NORMALIZED_PHYSICS_DEFAULTS as defaults } from './bassPhysicsDefaults';
import { computeGeometryFingerprint } from './bassAnalysisFingerprints';
import { buildCanonicalRoomResponse } from './buildCanonicalRoomResponse';

const physics = { ...defaults, rewSourceCurveMode:'product', disableLateField:true,
  disableModalPropagationPhase:true, debugModalPhaseConvention:'normal',
  debugModalHSign:'normal', rewParityModalMagnitudeScale:1 };

function frozenInputs(p) {
  const roomDims = typeof p.roomDims === 'string' ? JSON.parse(p.roomDims) : p.roomDims;
  const seatingPositions = p.seating_positions;
  const designated = seatingPositions.find(s => s.id === p.designated_rsp_seat_id);
  // Legacy snapshots store a zero sentinel for a centred RSP. Only use
  // the reconstruction if its geometry fingerprint matches exactly.
  const rspPosition = buildAuthoritativeRspPosition(roomDims, p.manual_rsp_y_m,
    p.manual_rsp_x_m || null, designated);
  const group = name => p.subwooferInstances.filter(s => s.enabled !== false &&
    (s.legacyGroup || s.group) === name).map(s => ({ ...s,
      position:{ ...s.position, z:deriveCentreZ(s,s.orientation || p[name+'_subs_cfg']?.orientation) } }));
  const layout = { frontSubsLive:group('front'), rearSubsLive:group('rear'), rspPosition };
  const sources = buildAuthoritativeBassSources({ ...layout,
    amplifierPowerPerSubW:p.spl_config?.subwooferAmplifierPowerW,
    autoAlignDelays:buildAuthoritativeAutoAlignDelays({ ...layout, enabled:p.spl_config?.autoAlignEnabled === true }) });
  return { roomDims, seatingPositions, rspPosition, sources };
}

const same = (a,b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) < 1e-6;
const memo = new WeakMap();
export function recoverBassDrawing(contract, project, liveInputs) {
  const gp = contract?.graphPayload;
  if (!gp || contract.responseBasis !== 'sub-only' || !contract.fingerprints?.geometry ||
      (gp.roomResponseCurve?.length && gp.perSeatRoomResponseCurves?.length)) return contract;
  try {
    const inputs = liveInputs || frozenInputs(project);
    const { sources, seatingPositions, rspPosition } = inputs;
    if (!rspPosition || !sources.length || !seatingPositions.length ||
        computeGeometryFingerprint({...physics,...inputs}) !== contract.fingerprints.geometry) return contract;
    const key = JSON.stringify([inputs.roomDims,rspPosition,seatingPositions,sources]);
    const cached = memo.get(gp);
    if (cached?.key === key) return {...contract,graphPayload:cached.graph};
    const sim = simulateAuthoritativeBassResponse({...inputs, physics, qStrategyOverride:physics.qStrategy});
    const { rspRawCurve, perSeatRawCurves } = buildAuthoritativeResponseCurves(sim.seatResponses);
    const physical = gp.physicalRawResponseCurve;
    const flat = buildCanonicalRoomResponse(sim.perSourceRspComplexTransfers);
    if (!physical?.length || physical.length !== rspRawCurve.length ||
        flat?.sourceCount !== sources.length || flat.pointCount !== physical.length ||
        !physical.every((p,i) => same(p.frequency,rspRawCurve[i].frequency) &&
          same(p.frequency,flat.points[i].frequency) && same(p.spl,rspRawCurve[i].spl) &&
          Number.isFinite(flat.points[i].spl))) return contract;

    // Seat and RSP output limits must reproduce the same level difference
    // as the raw transfers at every frequency. Never substitute an EQ trace.
    const seats = gp.postEqPerSeatCurves;
    const validSeats = seats?.length === seatingPositions.length &&
      new Set(seats.map(s=>s.seatId)).size === seats.length &&
      perSeatRawCurves.length === seats.length && seats.every(seat => {
        const raw = perSeatRawCurves.find(s => s.seatId === seat.seatId)?.responseData;
        return raw?.length === physical.length && seat.responseData.length === physical.length &&
          raw.every((p,i) => same(p.frequency,seat.responseData[i].frequency) &&
            same(p.frequency,gp.postEqRspCurve[i]?.frequency) &&
            same(p.spl-physical[i].spl,seat.responseData[i].maximumSpl-gp.postEqRspCurve[i].maximumSpl));
      });
    const graph = {...gp};
    if (!gp.roomResponseCurve?.length) graph.roomResponseCurve = flat.points;
    if (validSeats && !gp.perSeatRoomResponseCurves?.length) graph.perSeatRoomResponseCurves = perSeatRawCurves;
    memo.set(gp,{key,graph});
    return {...contract,graphPayload:graph};
  } catch {
    // Missing or incompatible evidence leaves the original export checks in force.
    return contract;
  }
}

