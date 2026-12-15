import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepareSourceDomainBoostAllowance, getSourceDomainBoostAllowance,
  getSystemSourceCapability,
} from '@/components/utils/subwooferCapability';
import { P14_SAFETY_MARGIN_DB } from '@/components/utils/p14CapabilityAuthority';
import { predictRealisticPostCalibrationCorrection } from '@/components/utils/realisticPostCalibrationPrediction';
import { curveSplAt, findAggregatePeakBoostViolations } from '@/components/utils/designEqPhysicsAuthority';

const mixed = () => [
  { model: 'sub3-12', amplifierPowerPerSubW: 500 },
  { modelKey: 'SUB2-12', subwooferAmplifierPowerW: 200 },
];
test('prepared allowance preserves individual powers, approved coverage and the single reserve', () => {
  for (const activeSubs of [mixed(), [{model:'SUB4-12'}], [{model:'unrecognised'}], []]) {
    for (const requestedSystemOutputDb of [108, 112, 115, 118]) {
      const options = {activeSubs, requestedSystemOutputDb, amplifierPowerPerSubW:750, usableLfHz:23};
      const at = prepareSourceDomainBoostAllowance(options);
      for (const frequency of [0, 16, 20, 23.7, 32, 45, 78, 110, 180, 200, 1000]) {
        for (const requestedBoostDb of [-1, 0, 1.5, 6, 9]) {
          const a = at(frequency, requestedBoostDb);
          assert.deepEqual(a, getSourceDomainBoostAllowance({...options, frequency, requestedBoostDb}));
          assert.equal(a.systemCapabilityDb, getSystemSourceCapability(activeSubs, frequency, 750));
          if (!a.frequencyCoveredByProducts) assert.equal(a.allowedBoostDb, 0);
          else assert.equal(a.allowedBoostDb, Math.max(0, Math.min(6, requestedBoostDb,
            a.systemCapabilityDb - P14_SAFETY_MARGIN_DB - requestedSystemOutputDb)));
        }
      }
    }
  }
});

test('a sweep holds its input snapshot and the next prediction reads changed products, power and demand', () => {
  const sub = {model:'SUB2-12', amplifierPowerPerSubW:50, tuning:{requestedOutputDb:112}};
  const at = prepareSourceDomainBoostAllowance({activeSubs:[sub]});
  const original = at(40, 6);
  sub.model = 'SUB4-12';
  sub.amplifierPowerPerSubW = 1000;
  sub.tuning.requestedOutputDb = 118;
  assert.deepEqual(at(40, 6), original);
  const next = prepareSourceDomainBoostAllowance({activeSubs:[sub]})(40, 6);
  assert.equal(next.currentSystemSourceOutputDb, 118);
  assert.equal(next.sourceCoverage[0].modelKey, 'sub4-12');
  assert.notEqual(next.systemCapabilityDb, original.systemCapabilityDb);
});

test('a 360-point prediction does not rebuild model keys for every requested boost', () => {
  let reads = 0;
  const activeSubs = [{get modelKey(){ reads++; return 'sub3-12'; }}];
  const maximumCapabilityCurve = Array.from({length:360}, (_, i)=>({frequency:20+i/2, spl:115}));
  const targetCurve = maximumCapabilityCurve.map(p=>({...p, spl:112}));
  const result = predictRealisticPostCalibrationCorrection({
    maximumCapabilityCurve, targetCurve, activeSubs, requestedSystemOutputDb:100,
    assessmentStartHz:20, assessmentEndHz:200, globalTrimDbOverride:-6,
  });
  assert.equal(result.correctionCurve.length,360);
  assert.ok(result.correctionCurve.some(p=>p.spl > 0));
  assert.equal(reads,1);
});

test('the aggregate peak guard preserves finite-point interpolation, endpoints and the 0.05 dB threshold', () => {
  const raw = [20, 25, 35, 45, 55, 70].map(frequency=>({frequency,spl:100}));
  const target = raw.map(p=>({...p,spl:95}));
  const post = [{frequency:25,spl:100.04}, {frequency:30,spl:NaN},
    {frequency:45,spl:100.12}, {frequency:55,spl:100.05}, {frequency:60,spl:101}];
  const expected = raw.map(p=>({frequencyHz:p.frequency, rawSpl:100, targetSpl:95,
    rawResidualDb:5, aggregateCorrectionDb:curveSplAt(post,p.frequency)-100})).filter(p=>p.aggregateCorrectionDb>0.05);
  assert.deepEqual(findAggregatePeakBoostViolations(raw,post,target),expected);
  assert.deepEqual(expected.map(p=>p.frequencyHz),[35,45,70]);
  assert.deepEqual(findAggregatePeakBoostViolations(raw,[],target),[]);
});
