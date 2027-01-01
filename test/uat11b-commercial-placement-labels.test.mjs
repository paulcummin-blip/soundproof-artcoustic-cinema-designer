import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutPlacementLabel as label,comparisonPlacementLabels} from '@/components/room/bass/bda/stage1LayoutCardCopy';
import {stage1Installation} from '@/components/room/bass/stage1/stage1Installation';
import {evaluateCurrentDesign} from '@/components/room/bass/bda/currentDesignEvaluation';
import {buildCommercialPlacementAdvice} from '@/components/room/bass/bda/stage1CommercialPlacementAdvice';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
const room={widthM:5,lengthM:6.2,heightM:2.5};
const make=(front,rear)=>({coordinates:[...front.map(x=>({x:x*5,y:0,placement:'front'})),...rear.map(x=>({x:x*5,y:6.2,placement:'rear'}))]});
const l=(f,r)=>label('Front and rear wall pairs',make(f,r),room);
test('front and rear labels accurately distinguish nominal layouts, custom and asymmetric pair geometry',()=>{
 assert.equal(l([.25,.75],[.25,.75]),'Front: ¼ width · Rear: ¼ width');
 assert.equal(l([1/3,2/3],[.25,.75]),'Front: ⅓ width · Rear: ¼ width');
 assert.equal(l([.25,.75],[0,1]),'Front: ¼ width · Rear: Corners');
 assert.equal(l([0,1],[1/3,2/3]),'Front: Corners · Rear: ⅓ width');
 assert.equal(l([.25,.75],[1/3,2/3]),'Front: ¼ width · Rear: ⅓ width');
 assert.equal(l([0,1],[.28,.72]),'Front: Corners · Rear: 28% / 72% width');
 assert.equal(l([.5],[.5]),'Front: Centre · Rear: Centre');
 assert.equal(l([], [0]),'Rear: Left corner');
 assert.equal(l([], [1]),'Rear: Right corner');
 assert.equal(l([.28,.72],[]),'Front: 28% / 72% width');
 assert.equal(l([.252,.748],[.3,.7]),'Front: 25.2% / 74.8% width · Rear: 30% / 70% width');
 assert.equal(l([.2496,.7504],[]),'Front: 24.96% / 75.04% width');
 assert.equal(l([.21,.72],[.3,.68]),'Front: 21% / 72% width · Rear: 30% / 68% width');
 assert.match(label('custom',{coordinates:[{x:1.4,y:1.2,placement:'front'}]},room),/Front area: 28% width, 120 cm from front wall/);
});
test('candidate wall corners retain correct name and precise centres distinguish nearby evaluated geometry',()=>{
 const o=make([.25,.75],[0,1]);
 const install=stage1Installation(room);
 o.comparisonCentres=o.coordinates.map(c=>({...install.centre({xNorm:c.x/5,yNorm:c.y/6.2}),placement:c.placement}));
 assert.equal(label('custom',o,room),'Front: ¼ width · Rear: Corners');
 const exact=make([.25,.75],[]);
 exact.comparisonCentres=[{x:1.26,y:.1375,z:.4,placement:'front'},{x:3.74,y:.1375,z:.4,placement:'front'}];
 assert.equal(label('custom',exact,room),'Front: 25.2% / 74.8% width');
 assert.deepEqual(exact.coordinates[0],{x:1.25,y:0,placement:'front'});
});
test('real evaluated positions and preference: seven-seat reconstruction, 10 mm vs 50 mm',()=>{
 const context={roomDims:room,rspPosition:{x:2.5,y:3.23,z:1.2},seatingPositions:[
  ...[1.9,2.5,3.1].map((x,i)=>({id:'R1S'+(i+1),x,y:3.23,z:1.2,priority:i===1?'primary':'secondary'})),
  ...[1.6,2.2,2.8,3.4].map((x,i)=>({id:'R2S'+(i+1),x,y:5.03,z:1.6,priority:i===1||i===2?'primary':'secondary'}))],physicsOptions};
 const base=[{x:1.25,y:.1375,z:1.1},{x:3.75,y:.1375,z:1.1},{x:1.25,y:6.0625,z:.4},{x:3.75,y:6.0625,z:.4}];
 const a={...evaluateCurrentDesign({context,centres:base}),isCurrent:true,evidenceKey:'start'};
 assert.equal(label(a.familyLabel,a,room),'Front: ¼ width · Rear: ¼ width');
 for(const mm of [10,50]){
  const centres=base.map(p=>({...p,x:p.x<2.5?p.x+mm/1000:p.x-mm/1000}));
  const b={...evaluateCurrentDesign({context,centres}),evidenceKey:'four'};
  const expected=mm===10?'Front: 25.2% / 74.8% width · Rear: 25.2% / 74.8% width':'Front: 26% / 74% width · Rear: 26% / 74% width';
  assert.equal(label(b.familyLabel,b,room),expected);
  const advice=buildCommercialPlacementAdvice([a,b],true);
  assert.equal(advice.cards.get('start').endorsed,true);
  assert.equal(advice.cards.get('four').endorsed,false);
  assert.doesNotMatch(advice.cards.get('start').commercialDescription,/cancellation|Hz|target not met/i);
  for(const o of [a,b]) assert.equal(o.recommendation.status,'not_recommended');
 }
});

test('when width placement is identical show only differing centre heights or depths in the compared labels',()=>{
 const a={...make([.25,.75],[.25,.75]),evidenceKey:'start',quantity:4};
 a.comparisonCentres=a.coordinates.map(c=>({...c,y:c.placement==='front'?.1375:6.0625,z:.4}));
 const b={...a,evidenceKey:'four',comparisonCentres:a.comparisonCentres.map(c=>({...c,z:c.placement==='front'?.6:.4}))};
 const labels=comparisonPlacementLabels([a,b],room);
 assert.equal(labels.get('start'),'Front: ¼ width · Rear: ¼ width · Front centre height 40 cm');
 assert.equal(labels.get('four'),'Front: ¼ width · Rear: ¼ width · Front centre height 60 cm');
 assert.equal(comparisonPlacementLabels([a,{...a,evidenceKey:'identical'}],room).get('start'),'Front: ¼ width · Rear: ¼ width');
});
