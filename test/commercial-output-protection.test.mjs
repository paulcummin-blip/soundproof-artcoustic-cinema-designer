import test from 'node:test';
import assert from 'node:assert/strict';
import {assessLocalOutput} from '@/components/room/bass/stage1/localOutputProtection';
import {tuningFromElectronic} from '@/components/room/bass/stage1/stage1ElectronicCarryForward';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {evaluateCandidate,prepareStage1Context} from '@/components/room/bass/stage1/stage1CandidateEvaluation';
const family=(shift=0)=>{
 const y=3.2843756179069703+shift;
 const context=prepareStage1Context({roomDims:{lengthM:6,widthM:4.5,heightM:2.5},rspPosition:{x:2.25,y,z:1.2},
 seatingPositions:[3,4].flatMap((n,r)=>Array.from({length:n},(_,c)=>({id:'seat-r'+(r+1)+'-c'+(c+1),x:2.25+(c-(n-1)/2)*.6,y:y+r*1.8,z:r?1.6:1.2,rowNumber:r+1,priority:Math.abs(c-(n-1)/2)<=.5?'primary':'secondary'}))),physicsOptions});
 // Evidence recorded with wall-plane point sources; this checks output protection, not mounting.
 context.installation={centre:s=>({x:s.xNorm*4.5,y:s.yNorm*6,z:.05})};
 const layout={id:'RP22_E',familyId:'RP22_E',quantity:4,sources:[[0,0],[1,0],[0,1],[1,1]].map(([xNorm,yNorm])=>({xNorm,yNorm}))};
 return {context,layout};
};
const replay=shift=>{const {context,layout}=family(shift);return evaluateCandidate(layout,context,{pointsPerOctave:32,returnResponseEvidence:true,electronic:true})};

import { evaluateStage2Placement as place, evaluateStage2ConfirmationWithTuning as confirm } from '@/components/room/bass/stage2/stage2CanonicalEvaluation';
const product=(shift,delay,trim,polarity,level=2)=>{
 const {context,layout}=family(shift);
 const finalist={...layout,sources:layout.sources.map(s=>({...s,xNorm:(s.xNorm?4.19:.31)/4.5,yNorm:(s.yNorm?5.8625:.1375)/6,coordinateSpace:'cabinet_centre'}))};
 const raw=place({...context,finalist,selectedSubModel:'sub3-12',amplifierPowerPerSubW:1000,subwooferBottomHeightM:0,frontOrientation:'vertical',rearOrientation:'vertical'});
 const tuning=layout.sources.map((s,sourceIndex)=>({sourceIndex,gainDb:s.yNorm?trim:0,delayMs:s.yNorm?0:delay,polarity:s.yNorm?polarity:1,phaseControlDeg:0}));
 return confirm(raw,{tuning,tuningVariant:'level-delay',provisionalElectronic:true,p14TargetBasis:'minimum',p14TargetLevel:level,p14TargetDb:106+level*3,p18TargetBasis:'minimum'});
};
test('Family linked four corners retain neutral evidence instead of sacrificing useful Primary pressure',()=>{
 for(const shift of [-.173,0]){
  const a=replay(shift);
  assert.equal(a.electronic.applied,false);
  assert.equal(a.electronic.rejectedOutput.primary.seatId,'seat-r1-c2');
  const p=a.electronic.rejectedOutput.primary;
  assert.ok(p.fromHz<50&&p.toHz>50&&Math.abs(p.lossDb-(shift ? 12.267 : 8.934))<.02);
  assert.ok(a.electronic.tuning.every(t=>t.delayMs===0&&t.gainDb===0));
  assert.equal(a.transfer.seatCurves.length,7);
 }
});
test('1 kW SUB3-12 product margin cannot excuse local cancellation, headroom and local output are separate',()=>{
 for(const args of [[-.173,18.5,-2,-1],[0,17.25,-5,-1],[0,3,-2,1]]){
  const r=product(...args);
  assert.ok(r.p14HeadroomDb>10);
  assert.equal(r.localOutput.eligible,false);
  assert.ok(Math.abs(r.localOutput.primary.lossDb-({18.5:12.541,17.25:8.999,3:6.728})[args[1]])<.02);
  assert.equal(r.achievedP18Hz>0,true);
 }
 const mild=product(0,.25,-.25,1);
 assert.equal(mild.localOutput.eligible,true);
});
test('a peak cut to the neutral target is permitted, a meaningful new dip is refused, pinhole losses are power averaged',()=>{
 const seats=f=>[true,false].map((isPrimary,s)=>({seatId:String(s),isPrimary,responseData:Array.from({length:201},(_,i)=>({frequency:i+15,spl:f(i+15,s)}))}));
 const peak=seats(hz=>hz>=43&&hz<=60?119:100), flat=seats(()=>100);
 assert.ok(assessLocalOutput(peak,seats((hz)=>hz>=43&&hz<=60?105:100),100).passed);
 assert.ok(assessLocalOutput(flat,seats(hz=>hz===50?60:100),100).passed);
 const loss=assessLocalOutput(flat,seats((hz,s)=>s&&hz>=44&&hz<58?86:100),100);
 assert.equal(loss.passed,false);assert.equal(loss.worst.priority,'secondary');
 assert.equal(assessLocalOutput(flat,[],100).passed,false);
 assert.equal(assessLocalOutput(flat,flat,NaN).passed,false);
});
test('never reuse unverified historic settings as a new product recommendation',()=>{
 const electronic={applied:true,tuning:[{sourceIndex:0,delayMs:1,gainDb:-1,phaseControlDeg:45,polarity:1}]};
 assert.equal(tuningFromElectronic(electronic,1),null);
 assert.equal(tuningFromElectronic({...electronic,localOutput:{passed:true}},1)[0].phaseControlDeg,45);
});