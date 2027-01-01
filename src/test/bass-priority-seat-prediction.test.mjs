// BASS-OPT-02: synthetic seven-seat/four-sub regression. No saved project data or filters.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { simulateAuthoritativeBassResponse } from '../components/room/bass/authoritativeBassResponseEngine';
import { computeUsableLfHz, computeTransitionHz } from '../components/room/bass/stage2/stage2CanonicalEvaluation';
import { buildAuthoritativeResponseCurves } from '../components/room/bass/useAuthoritativeBassResponse';
import { computeGeometryFingerprint, computeProductFingerprint, computeCalibrationFingerprint } from '../components/room/bass/bassAnalysisFingerprints';
import { generateCanonicalCandidatePool } from '../components/utils/canonicalBassOptimiser';
import { selectCandidateFromPool } from '../components/utils/bassCandidatePoolSelection';
import { buildFinalOptimisedBassResponse } from '../components/room/bass/finalOptimisedBassResponse';
import { evaluateCanonicalBassAuthority } from '../components/utils/canonicalBassAuthorityEvaluation';

const fixture = {
  "roomDims": {
    "width": 5,
    "length": 6.2,
    "height": 3,
    "widthM": 5,
    "lengthM": 6.2,
    "heightM": 3
  },
  "physics": {
    "surfaceAbsorption": {
      "front": 0.3,
      "back": 0.3,
      "left": 0.3,
      "right": 0.3,
      "ceiling": 0.3,
      "floor": 0.3
    },
    "roomDamping": 20,
    "enableRewCoreReflections": false,
    "rewSourceCurveMode": "product",
    "modalSourceReferenceMode": "existing",
    "modalGainScalar": 1,
    "axialQ": 4,
    "modalStorageMode": "none",
    "propagationPhaseScale": 0,
    "disableReflectionPhaseJitter": false,
    "disableReflectionCoherenceWeight": false,
    "disableLateField": true,
    "disableModalPropagationPhase": true,
    "mute68HzAxialMode": false,
    "debugDisableModalContribution": false,
    "rewParityFieldMode": "full_field",
    "modalDistanceBlend": 0.55,
    "overrideConstantAxialQ": false,
    "overrideAbsorptionAxialQ": false,
    "debugMode200Multiplier": 1,
    "debugModalPhaseConvention": "normal",
    "debugModalHSign": "normal",
    "reflectionGainScale": 1,
    "rewParityModalMagnitudeScale": 1,
    "modalCoherenceMode": "coherent",
    "highOrderAxialScale": 1,
    "rewModalBandwidthScale": 0.55,
    "runtimeVectorCapture": false
  },
  "rspPosition": {
    "id": "rsp",
    "x": 2.5,
    "y": 4.004,
    "z": 1.2
  },
  "seatingPositions": [
    {
      "id": "s1",
      "x": 1.9,
      "y": 3.55,
      "z": 1.2,
      "priority": "secondary",
      "isPrimary": false
    },
    {
      "id": "s2",
      "x": 2.5,
      "y": 3.55,
      "z": 1.2,
      "priority": "primary",
      "isPrimary": true
    },
    {
      "id": "s3",
      "x": 3.1,
      "y": 3.55,
      "z": 1.2,
      "priority": "secondary",
      "isPrimary": false
    },
    {
      "id": "s4",
      "x": 1.6,
      "y": 5.35,
      "z": 1.6,
      "priority": "secondary",
      "isPrimary": false
    },
    {
      "id": "s5",
      "x": 2.2,
      "y": 5.35,
      "z": 1.6,
      "priority": "primary",
      "isPrimary": false
    },
    {
      "id": "s6",
      "x": 2.8,
      "y": 5.35,
      "z": 1.6,
      "priority": "primary",
      "isPrimary": false
    },
    {
      "id": "s7",
      "x": 3.4,
      "y": 5.35,
      "z": 1.6,
      "priority": "secondary",
      "isPrimary": false
    }
  ],
  "sources": [
    {
      "id": "sub1",
      "x": 1,
      "y": 0.1375,
      "z": 0.8713348484338266,
      "delayMs": 15.5,
      "modelKey": "sub3-12",
      "tuning": {
        "gainDb": 0,
        "delayMs": 15.5,
        "polarity": 0,
        "phaseControlDeg": 175,
        "sourceId": "sub1"
      },
      "subwooferAmplifierPowerW": 1000
    },
    {
      "id": "sub2",
      "x": 4,
      "y": 0.1375,
      "z": 0.8713348484338266,
      "delayMs": 15.5,
      "modelKey": "sub3-12",
      "tuning": {
        "gainDb": 0,
        "delayMs": 15.5,
        "polarity": 0,
        "phaseControlDeg": 175,
        "sourceId": "sub2"
      },
      "subwooferAmplifierPowerW": 1000
    },
    {
      "id": "sub3",
      "x": 1,
      "y": 6.0625,
      "z": 0.4,
      "delayMs": 7.75,
      "modelKey": "sub3-12",
      "tuning": {
        "gainDb": 0,
        "delayMs": 7.75,
        "polarity": 180,
        "phaseControlDeg": 40,
        "sourceId": "sub3"
      },
      "subwooferAmplifierPowerW": 1000
    },
    {
      "id": "sub4",
      "x": 4,
      "y": 6.0625,
      "z": 0.4,
      "delayMs": 7.75,
      "modelKey": "sub3-12",
      "tuning": {
        "gainDb": 0,
        "delayMs": 7.75,
        "polarity": 180,
        "phaseControlDeg": 40,
        "sourceId": "sub4"
      },
      "subwooferAmplifierPowerW": 1000
    }
  ]
};
test('Priority changes invalidate calibration only; not acoustic transfer or product identity', () => {
  const changed = { ...fixture, seatingPositions: fixture.seatingPositions.map((s, i) => i === 0 ? {...s, priority:'primary'} : s) };
  assert.equal(computeGeometryFingerprint(fixture), computeGeometryFingerprint(changed));
  assert.equal(computeProductFingerprint(fixture), computeProductFingerprint(changed));
  assert.notEqual(computeCalibrationFingerprint(fixture), computeCalibrationFingerprint(changed));
  assert.equal(computeCalibrationFingerprint(fixture), computeCalibrationFingerprint({...fixture, seatingPositions:[...fixture.seatingPositions].reverse()}));
});

test('Production prediction uses priority class, not the internal RSP/MLP flag, and preserves shared response physics', () => {
  const simulation = simulateAuthoritativeBassResponse({...fixture, qStrategyOverride:'ab_corrected', capturePerSourcePerSeat:true});
  const {rspRawCurve, perSeatRawCurves} = buildAuthoritativeResponseCurves(simulation.seatResponses, fixture.seatingPositions);
  assert.deepEqual(perSeatRawCurves.filter(s=>s.isPrimary).map(s=>s.seatId).sort(), ['s2','s5','s6']);
  const options = {rawCurve:rspRawCurve,activeSubs:fixture.sources,usableLfHz:computeUsableLfHz(fixture.sources),
    transitionHz:computeTransitionHz(fixture.roomDims),correctionEndHz:200,selectedP14TargetDb:112,
    p14TargetBasis:'minimum',p14TargetLevel:2,p18TargetBasis:'minimum',perSourceComplexTransfers:simulation.perSourceRspComplexTransfers,responseBasis:'sub-only'};
  const evaluate = (seats) => {
    const selection=selectCandidateFromPool(generateCanonicalCandidatePool({...options,perSeatRawCurves:seats}));
    const candidate=selection.selectedCandidate;
    const canonicalResult=buildFinalOptimisedBassResponse({optimisationResult:selection,selectedLayout:fixture.sources});
    const authority=evaluateCanonicalBassAuthority({canonicalResult,activeSubs:fixture.sources,usableLfHz:options.usableLfHz,p14TargetBasis:'minimum',p18TargetBasis:'minimum',requestedLevel:2});
    return {candidate,authority};
  };
  const baseline=evaluate(perSeatRawCurves.map(s=>({...s,isPrimary:false})));
  const next=evaluate(perSeatRawCurves);
  assert.equal(baseline.candidate.prioritySeatPrediction.applied,false);
  assert.equal(next.candidate.prioritySeatPrediction.applied,true);
  assert.ok(next.candidate.prioritySeatPrediction.predictedPrimaryRmsDb < next.candidate.prioritySeatPrediction.baselinePrimaryRmsDb);
  assert.equal(next.candidate.generatedFilterBank.length,0);
  assert.equal(next.candidate.physicalEqAuthorityPassed,true);
  const b=baseline.authority,n=next.authority;
  assert.equal(n.achievedP19Level,b.achievedP19Level);
  assert.equal(n.requestedP14Pass,true);
  assert.equal(n.achievedP18Level,b.achievedP18Level);
  assert.deepEqual(n.idealHouseTarget,b.idealHouseTarget);
  assert.deepEqual([n.assessmentStartHz,n.assessmentEndHz],[b.assessmentStartHz,b.assessmentEndHz]);
  for(const seat of n.alignedPostEqSeatResponses){
    const prev=b.alignedPostEqSeatResponses.find(s=>s.seatId===seat.seatId);
    for(let i=0;i<seat.responseData.length;i++)assert.ok(Math.abs((seat.responseData[i].spl-n.alignedPostEqRsp[i].spl)-(prev.responseData[i].spl-b.alignedPostEqRsp[i].spl))<1e-8);
    if(!seat.isPrimary)assert.ok(n.perSeatP20Results.find(s=>s.seatId===seat.seatId).level>=b.perSeatP20Results.find(s=>s.seatId===seat.seatId).level);
  }
});

