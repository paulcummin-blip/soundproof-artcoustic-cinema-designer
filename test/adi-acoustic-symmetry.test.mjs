// EP-18. Independently calculate every listener. No mirrored values are copied.
import { deriveResponseAnchoredTarget } from "@/components/utils/houseCurveTargetAuthority";
import { artcousticHouseCurveOffsetAt } from "@/components/utils/artcousticHouseCurve";
import test from "node:test";
import assert from "node:assert/strict";
import { buildRecommendationVerdict, markAcousticRanking } from "@/components/room/bass/bda/stage1RecommendationVerdict";
import { buildPrimarySeatingGuidance, primarySeatDiagnostics } from "@/components/room/bass/bda/primarySeatingGuidance";
import { searchPolarity } from "@/components/room/bass/stage2/stage2TuningSearch";
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {computeStage1SourceTransfer as transfer,prepareStage1Context} from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import {STAGE1_FALLBACK_SOURCE_HEIGHT_M as z} from '@/components/room/bass/stage1/stage1Constants';
import {qualifyStage1Response as qualify} from '@/components/room/bass/stage1/stage1AcousticQualification';
import {resumWithTuning as sum,searchDelayPolarityTrim as search} from '@/components/room/bass/stage2/stage2TuningSearch';
import {applyBassSmoothing as smooth} from '@/components/room/bass/bassGraphSmoothing';
import {aggregateResponseDbAt as eq} from '@/components/utils/designEqBankLimits';

const roomDims = {widthM:4.5, lengthM:6, heightM:2.4};
const rspPosition = {x:2.25, y:3.139, z:1.2};
const seats = [[1.65,2.25,2.85],[1.35,1.95,2.55,3.15]].flatMap((row,r) => row.map((x,c) => ({
  id: 'r'+(r+1)+'c'+(c+1), x, rowNumber:r+1, y:r ? 4.3992907435511315 : 2.599290743551132,
  z:r ? 1.6 : 1.2, priority: c && c<row.length-1 ? 'primary' : 'secondary'
})));
const pairs = [['r1c1','r1c3'],['r2c1','r2c4'],['r2c2','r2c3']];
const ids = ['rsp',...seats.map(s=>s.id)];
const ctx = prepareStage1Context({roomDims,rspPosition,seatingPositions:seats,physicsOptions});
// This evidence was recorded with wall-plane point sources. Pin that geometry:
// it tests superposition and tuning, not where a mounted cabinet stands.
ctx.installation = {centre: s => ({x: s.xNorm*roomDims.widthM, y: s.yNorm*roomDims.lengthM, z: 0.05})};
const bank = [[22,6,-6],[120,4,-4],[28,6,-2],[80,6,-1]].map(([frequencyHz,Q,gainDb]) => ({enabled:true,frequencyHz,Q,gainDb}));
function create(xs, ys) {
  const sources = ys.flatMap(yNorm=>xs.map(xNorm=>({xNorm,yNorm})));
  const transfers = sources.flatMap((s,sourceIndex)=>{
    const entry=transfer(s,ctx,32);
    return ids.map((seatId,j)=>{
      const t=entry[j?'__seat_'+(j-1)+'__':'__rsp__'];
      return {seatId,sourceIndex,points:t.complexPressure.map(({re,im},i)=>({frequency:t.freqsHz[i],re,im}))};
    });
  });
  const neutral=sources.map(()=>({delayMs:0,gainDb:0,polarity:0,phaseControlDeg:0}));
  const aligned=sources.map((s,i)=>s.yNorm ? {delayMs:19,gainDb:-3,polarity:-1,phaseControlDeg:0} : neutral[i]);
  function render(tuning=neutral,filters=[],reverse=false) {
    const sums=sum(reverse?[...transfers].reverse():transfers,reverse?[...tuning].reverse():tuning,ids);
    return Object.fromEntries(ids.map(id=>[id,sums[id].freqsHz.map((frequency,i)=>({
      frequency,spl:sums[id].splDb[i]+eq(frequency,filters)
    }))]));
  }
  return {sources,transfers,neutral,aligned,render};
}
const layout=create([.21,.79],[0,1]);
const corners=create([0,1],[0,1]);
function compare(a,b) {
  assert.ok(a.length>=120);
  assert.equal(a.length,b.length);
  a.forEach(({frequency,spl},i)=>{
    assert.equal(frequency,b[i].frequency);
    assert.ok(Math.abs(spl-b[i].spl)<1e-9, 'mirror mismatch at '+frequency+' Hz');
  });
}
test('raw complex superposition gives matching mirrored curves for one, two and four sources',()=>{
  for(const room of [create([.5],[1]),create([.2,.8],[1]),corners,layout]){
    const c=room.render();
    for(const [a,b] of pairs) compare(c[a],c[b]);
  }
});
test('paired alignment, trim, inversion, all-pass and PEQ preserve every sample under source reversal',()=>{
  for(const phaseControlDeg of [0,35]){
    const settings=layout.aligned.map(t=>t.delayMs ? {...t,phaseControlDeg}:t);
    const c=layout.render(settings,bank),rev=layout.render(settings,bank,true);
    for(const id of ids) compare(c[id],rev[id]);
    for(const [a,b] of pairs){
      compare(c[a],c[b]);
      for(const mode of ['third','sixth']) compare(smooth(c[a],mode),smooth(c[b],mode));
    }
  }
});
function verdict(c,order){
  const qualification=qualify({rspCurve:c.rsp,seatCurves:order.map(s=>({originalSeatId:s.id,responseData:c[s.id]})),
    seatingPositions:order,key:'case'});
  const recommendation=buildRecommendationVerdict({}, {qualification},'case',true);
  const options=markAcousticRanking([{quantity:4,ready:true,recommendation,qualificationCurves:qualification.curves}]);
  const diag=primarySeatDiagnostics(options,order,roomDims.widthM);
  assert.equal(diag.seats.find(s=>s.seatId==='r2c2').mirroredPartnerId,'r2c3');
  assert.equal(buildPrimarySeatingGuidance(options,order,roomDims.widthM),null);
  return options[0].recommendation;
}
test('assessments and ADI recommendation protect both equivalent seats, including after reordering',()=>{
  for(const c of [corners.render(),layout.render(layout.aligned,bank)]){
    const rec=verdict(c,seats),rev=verdict(c,[...seats].reverse());
    assert.ok(rec.evidence);
    assert.equal(rec.status,rev.status);
    assert.equal(rec.tier,rev.tier);
    assert.deepEqual(rec.reasons,rev.reasons);
    for(const group of ['primary','secondary']){
      for(const key of ['p20','responseQuality']){
        const x=rec.evidence[key][group];
        assert.deepEqual(x.worstSeatIds,rev.evidence[key][group].worstSeatIds);
        assert.ok(x.worstSeatIds.length);
        if(x.worstSeatIds.length>1) assert.equal(x.worstSeatId,null);
      }
    }
    for(const [a,b] of pairs)for(const rows of [rec.evidence.seatResults,rec.evidence.responseQuality.seats]){
      const x=rows.find(s=>s.seatId===a),y=rows.find(s=>s.seatId===b);
      assert.equal(x.priority,y.priority);
      assert.equal(x.hz,y.hz);
      assert.ok(Math.abs(x.deviationDb-y.deviationDb)<1e-9);
    }
  }
  const e=verdict(corners.render(),seats).evidence;
  assert.deepEqual(e.p20.primary.worstSeatIds,['r2c2','r2c3']);
  assert.deepEqual(e.failures.find(f=>f.group==='secondary').seatIds,['r2c1','r2c4']);
});
test('genuine left/right differences survive calculation and diagnosis',()=>{
  for(const patch of [{gainDb:-2},{delayMs:1},{phaseControlDeg:35},{polarity:-1}]){
    const c=layout.render(layout.neutral.map((t,i)=>i?t:{...t,...patch}));
    assert.ok(c.r2c2.some((p,i)=>Math.abs(p.spl-c.r2c3[i].spl)>0.1));
    const rows=verdict(c,seats).evidence.seatResults;
    assert.ok(Math.abs(rows.find(s=>s.seatId==='r2c2').deviationDb-rows.find(s=>s.seatId==='r2c3').deviationDb)>1e-6);
  }
});
test('an RSP cancelled down to the numerical floor cannot win by appearing flat',()=>{
  const rsp=corners.transfers.filter(t=>t.seatId==='rsp');
  const trap=corners.render(corners.neutral.map((t,i)=>({...t,polarity:i===1||i===2?-1:0})));
  assert.ok(trap.rsp.every(p=>p.spl===-200));
  assert.ok(trap.r2c1.some(p=>p.spl>0));
  const result=searchPolarity(rsp,[0,0,0,0],null);
  assert.ok(Number.isFinite(result.score)&&result.score>0);
  const finalists=search(rsp,corners.sources).finalists;
  assert.ok(finalists.length);
  for(const {tuning,score} of finalists){
    assert.ok(Number.isFinite(score));
    assert.ok(corners.render(tuning).rsp.some(p=>p.frequency>=20&&p.frequency<=120&&p.spl>0));
  }
});


test('polarity search distinguishes usable flat output from roundoff and keeps isolated nulls',()=>{
  const source=values=>({points:values.map((re,i)=>({frequency:30+20*i,re,im:0}))});
  const flat=source([1,1,1,1]);
  assert.equal(searchPolarity([flat,flat],[0,0],null).score,0);
  for(const scale of [1,1e6]){
    const rising=source([1,2,4,8].map(x=>x*scale));
    const almost=source([1,2,4,8].map(x=>x*scale+1e-13*scale));
    assert.deepEqual(searchPolarity([rising,almost],[0,0],null).polarities,[0,0]);
  }
  const withNull=source([1,0,2,3]);
  assert.ok(Number.isFinite(searchPolarity([withNull,withNull],[0,0],null).score));
});

// End-to-end EP-18 evidence at unchanged input level, before changing any anchor.
test('the paired trial improves occupied worst error even with the baseline anchor locked',()=>{
  const baseline=layout.render(), tuned=layout.render(layout.aligned,bank);
  const primary=seats.filter(s=>s.priority==='primary');
  const target=c=>deriveResponseAnchoredTarget({
    rawCurve:c.rsp.map(({frequency},i)=>({frequency,
      spl:primary.reduce((sum,s)=>sum+c[s.id][i].spl,0)/primary.length})),
    startHz:20,endHz:120,
  });
  const error=(c,id,anchor)=>Math.max(...smooth(c[id],'third')
    .filter(p=>p.frequency>=20&&p.frequency<=120)
    .map(p=>Math.abs(p.spl-anchor-artcousticHouseCurveOffsetAt(p.frequency))));
  const before=target(baseline),after=target(tuned);
  assert.ok(Math.abs(after-before+2.14)<.02);
  const worst=c=>Math.max(...seats.map(s=>error(c,s.id,before)));
  assert.ok(worst(tuned)<worst(baseline));
  for(const {id} of seats){
    assert.ok(error(tuned,id,after)<5);
    assert.ok(error(tuned,id,after)<error(baseline,id,before));
  }
  // Do not conflate the occupied-seat result with a pass at the RSP.
  assert.ok(error(tuned,'rsp',after)>6);
});