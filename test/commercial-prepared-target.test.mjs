import test from "node:test";
import assert from "node:assert/strict";
import { prepareTargetContract, acceptsPreparedTarget } from "@/components/room/bass/prepareTargetContract";
import { buildCompactContractFromWorkerResult } from "@/components/room/bass/p14TargetContractBuilder";
import { simulateAuthoritativeBassResponse } from "@/components/room/bass/authoritativeBassResponseEngine";
import { buildAuthoritativeResponseCurves } from "@/components/room/bass/useAuthoritativeBassResponse";
import { generateCandidatePool } from "@/components/utils/bassOperatingEnvelopeOptimiser";
import { BASS_OPTIMISER_VERSIONS } from "@/components/room/bass/bassOptimiserWorkerProtocol";
import { isAuthoritativeBassContract } from "@/components/room/bass/completedBassResultPersistence";
import { isValidLimitedP14Contract } from "@/components/room/bass/p14LimitedTargetAuthority";

test("worker preparation preserves every field of the two-subwoofer occupied room contract", () => {
  const MODEL_KEY = "SUB2-12", TARGET_DB = 112, TARGET_LEVEL = 2;
  const room = {id:"room-b", roomDims:{widthM:4, lengthM:6.3, heightM:2.4},
    rspPosition:{id:"rsp", x:2, y:3.5, z:1.2},
    seatingPositions: [3.5,4.8].flatMap(y => [1,2,3].map(x => ({id:String(x)+"-"+y,x,y,z:1.2,isPrimary:y===3.5})))};
  const fixed = {quantity:2,comparison:"current practical",tuning:{gainsDb:[0,0],delaysMs:[0,0]},
    sources:[1,3].map(x=>({x,y:6.2,z:0.35,placement:"rear"}))};
const transitionHz = 2000 * Math.sqrt(0.4 / (room.roomDims.widthM * room.roomDims.lengthM * room.roomDims.heightM));

const PHYSICS = Object.freeze({
  surfaceAbsorption: { front: 0.3, back: 0.3, left: 0.3, right: 0.3, ceiling: 0.3, floor: 0.3 },
  qStrategy: "ab_corrected", enableRewCoreReflections: false, roomDamping: 20,
  axialQ: 4, modalSourceReferenceMode: "existing", modalGainScalar: 1,
  modalDistanceBlend: 0.55, modalStorageMode: "none", propagationPhaseScale: 0,
  disableReflectionPhaseJitter: false, disableReflectionCoherenceWeight: false,
  disableLateField: true, disableModalPropagationPhase: true, mute68HzAxialMode: false,
  debugDisableModalContribution: false, rewParityFieldMode: "full_field",
  overrideConstantAxialQ: false, overrideAbsorptionAxialQ: false, debugMode200Multiplier: 1,
  reflectionGainScale: 1, rewParityModalMagnitudeScale: 1, modalCoherenceMode: "coherent",
  highOrderAxialScale: 1, rewModalBandwidthScale: 0.55, rewSourceCurveMode: "product",
  runtimeVectorCapture: false,
});

  const sources = fixed.sources.map((position, index) => ({
    id: `${room.id}-q${fixed.quantity}-${fixed.comparison.replaceAll(" ", "-")}-sub-${index + 1}`,
    modelKey: MODEL_KEY, subwooferAmplifierPowerW: 1000, ...position, enabled: true,
    tuning: { gainDb: fixed.tuning.gainsDb[index], delayMs: fixed.tuning.delaysMs[index], polarity: 0, requestedOutputDb: TARGET_DB },
  }));

  const simulation = simulateAuthoritativeBassResponse({
    roomDims: room.roomDims, seatingPositions: room.seatingPositions,
    rspPosition: room.rspPosition, sources, physics: PHYSICS, qStrategyOverride: "ab_corrected",
  });
  const curves = buildAuthoritativeResponseCurves(simulation.seatResponses);
  const primaryIds = new Set(room.seatingPositions.filter((s) => s.isPrimary).map((s) => s.id));
  const perSeatRawCurves = curves.perSeatRawCurves.map((s) => ({ ...s, isPrimary: primaryIds.has(s.seatId) }));

  const fingerprint = `post-fix-p19:${room.id}:q${fixed.quantity}:${fixed.comparison}`;
  const pool = generateCandidatePool({
    rawCurve: curves.rspRawCurve, perSeatRawCurves, activeSubs: sources,
    usableLfHz: 22, transitionHz, correctionEndHz: 200,
    perSourceComplexTransfers: simulation.perSourceRspComplexTransfers,
    normalizedTransferFingerprint: fingerprint, calibrationFingerprint: fingerprint,
    selectedP14TargetDb: TARGET_DB, p14TargetBasis: "minimum", p14TargetLevel: TARGET_LEVEL,
    p18TargetBasis: "minimum", collectDiagnostics: false,
  });

  const target = {key:"minimum-L2",level:2,basis:"minimum",db:112,p18TargetBasis:"minimum",p14RequiredExtensionHz:30,p18RequiredExtensionHz:30};
  const context = { sources, target, usableLfHz:22, rspRawCurve:curves.rspRawCurve, perSeatRawCurves,
    primarySeatIds:[...primaryIds], fingerprints:{geometry:"geometry",product:"product",calibration:fingerprint} };
  const message = {pool,fingerprint,...BASS_OPTIMISER_VERSIONS};
  const old = buildCompactContractFromWorkerResult({...context,workerResult:{...structuredClone(message),calibrationFingerprint:fingerprint}});
  const prepared = structuredClone(prepareTargetContract(message,structuredClone({preparation:{...context,base:"base",calibrationFingerprint:fingerprint}})));
  assert.ok(isAuthoritativeBassContract(old) || isValidLimitedP14Contract(old));
  assert.ok(acceptsPreparedTarget(prepared,target,"base",fingerprint,fingerprint));
  for (const [key,val] of Object.entries({base:"other",targetKey:"minimum-L3",fingerprint:"other",calibrationFingerprint:"other"}))
    assert.equal(acceptsPreparedTarget({...prepared,[key]:val},target,"base",fingerprint,fingerprint),false);
  assert.deepEqual(prepared.contract,old);
});
