import test from 'node:test';
import assert from 'node:assert/strict';
import { findSustainedDepressions, buildPrimaryNullMarkers } from '@/components/room/bass/bda/stage1PrimaryNullMarkers';
import { primaryCancellationEvidence, selectPreliminaryPlacement } from '@/components/room/bass/bda/stage1CancellationJudgement';
import { bestAcousticLayoutKeys } from '@/components/room/bass/bda/stage1LayoutCardCopy';
import { compareWithDesign } from '@/components/room/bass/bda/currentDesignAdvice';
import { buildStage1PreviewFromQualification } from '@/components/room/bass/bda/stage1ResponseRecovery';

const span = (depthDb, widthHz) => [
  {frequency: 39, depthDb: 0}, {frequency: 40, depthDb}, {frequency: 40 + widthHz, depthDb}, {frequency: 41 + widthHz, depthDb: 0},
];

test('approved depths and continuous width: both boundaries are inclusive', () => {
  for (const [depth, width, significant] of [[3,15,false],[5,20,false],[6,10,true],[10,2,false],[10,15,true],[18,12,true],[6,9.99,false]]) {
    assert.equal(findSustainedDepressions(span(depth,width)).length === 1, significant, `${depth} dB over ${width} Hz`);
  }
  assert.equal(findSustainedDepressions([40,45,46,47,52].map((frequency,i)=>({frequency, depthDb:i===2?0:6}))).length,0);
});

const event = (centreHz, depthDb) => ({ centreHz, depthDb, widthHz: 12 });
const layout = (id, events, {status='does_not_qualify', primary=16.39, secondary=16.34, response=16.28, output=98.16, quantity=2}={}) => {
  const qualification = { status, p19:{deviationDb:3.12},p20:{primary:{worstDb:primary},secondary:{worstDb:secondary}},responseQuality:{primary:{worstDb:response}} };
  return { id, evidenceKey:id, ready:true, quantity, qualification, primaryCancellations:events, screening:{efficiencyIndicator:output},
    recommendation:{status:status==='qualifies'?'recommended':'not_recommended',evidence:qualification} };
};

test('0.10 dB consistency difference cannot outweigh a significant dip without another material trade-off', () => {
  const former = layout('former',[event(97,20.96)]);
  const improved = layout('improved',[],{primary:16.49});
  assert.equal(selectPreliminaryPlacement(former,[former,improved]),improved);
  assert.deepEqual(bestAcousticLayoutKeys([former,improved]),['improved']);
  assert.equal(compareWithDesign(former,improved).better,true);
  const quarter = layout('quarter',[event(51.56,11.27),event(90.55,12.22)],{primary:16.49});
  assert.equal(selectPreliminaryPlacement(former,[former,quarter]),former, 'do not trade away the foundation for upper bass');
});

test('protects qualification, Primary performance, Secondary consistency and useful output', () => {
  const incumbent = layout('incumbent',[event(45,12)],{status:'qualifies'});
  for (const changes of [{status:'does_not_qualify'}, {primary:17.5}, {response:17.3}, {secondary:18.5}, {output:95}]) {
    const candidate = layout('candidate', [], {status:'qualifies', ...changes});
    assert.equal(selectPreliminaryPlacement(incumbent,[incumbent,candidate]),incumbent);
  }
  const missing = layout('missing', null, {status:'qualifies'});
  assert.equal(selectPreliminaryPlacement(incumbent,[incumbent,missing]),incumbent);
  const bothBands=layout('both',[event(45,12),event(97,19)]);
  const upper=layout('upperImprovement',[event(45,12)]);
  const foundation=layout('foundationImprovement',[event(97,19)]);
  assert.equal(selectPreliminaryPlacement(bothBands,[bothBands,upper,foundation]),foundation);
  assert.equal(selectPreliminaryPlacement(upper,[upper,layout('equivalent',[event(46,11.5)])]),upper);
});

test('ranking evidence and the graph consume the same Primary events and ignore Secondary-only dips', () => {
  const frequencies = Array.from({length:101},(_,i)=>20+i);
  const wide = frequencies.map(hz=>hz>=88&&hz<=106?-12:0);
  const narrow = frequencies.map(hz=>hz===70?-28:0);
  const qualificationCurves = { frequencies, rsp:frequencies.map(()=>0), seats:[
    {seatId:'P',priority:'primary',spl:wide}, {seatId:'S',priority:'secondary',spl:narrow},
  ] };
  const events=primaryCancellationEvidence(qualificationCurves);
  const preview=buildStage1PreviewFromQualification({ready:true,evidenceKey:'result',qualificationCurves,primaryCancellations:events});
  assert.ok(events.length>0);
  assert.equal(preview.nullMarkers.length,1);
  assert.deepEqual(preview.nullMarkers,buildPrimaryNullMarkers(preview));
  assert.equal(preview.nullMarkers[0].depthDb,events[0].depthDb);
  const secondaryOnly={...qualificationCurves,seats:[{seatId:'P',priority:'primary',spl:narrow},{seatId:'S',priority:'secondary',spl:wide}]};
  assert.deepEqual(primaryCancellationEvidence(secondaryOnly),[]);
});