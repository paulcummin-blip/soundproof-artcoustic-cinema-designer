import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Renderer from 'react-test-renderer';
import Cards from '@/components/room/bass/bda/Stage1LayoutCards';
import { buildCommercialPlacementAdvice as advice, samePracticalInstallation as near } from '@/components/room/bass/bda/stage1CommercialPlacementAdvice';
import { buildStage1PreviewFromQualification, normalisePreviewsForDisplay } from '@/components/room/bass/bda/stage1ResponseRecovery';
import { prepareStage1Context, evaluateCandidate } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { buildStage1Option } from '@/components/room/bass/bda/stage1RecommendationSelection';
import { evaluateCurrentDesign } from '@/components/room/bass/bda/currentDesignEvaluation';
import { stage1Installation } from '@/components/room/bass/stage1/stage1Installation';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const marked=a=>[...a.cards].filter(([,v])=>v.endorsed).map(([k])=>k);
const centres=[{x:1.25,y:.1375,z:1.1,placement:'front'},{x:3.75,y:.1375,z:1.1,placement:'front'},{x:1.25,y:6.0625,z:.4,placement:'rear'},{x:3.75,y:6.0625,z:.4,placement:'rear'}];
const context={roomDims:{widthM:5,lengthM:6.2,heightM:2.5},rspPosition:{x:2.5,y:3.23,z:1.2},seatingPositions:[
 ...[1.9,2.5,3.1].map((x,i)=>({id:'R1S'+(i+1),x,y:3.23,z:1.2,priority:i===1?'primary':'secondary'})),
 ...[1.6,2.2,2.8,3.4].map((x,i)=>({id:'R2S'+(i+1),x,y:5.03,z:1.6,priority:i===1||i===2?'primary':'secondary'}))],physicsOptions};
const event=(depth=7)=>({scope:'seat',seatId:'p',priority:'primary',centreHz:101,startHz:95,endHz:107,widthHz:12,depthDb:depth});
function fixture(key,{current=false,dx=0,dy=0,dz=0,pr=3,pc=2,sc=3,sr=3,depth=0,qualified=true,output=0,spread=3}={}){
 const e=depth?event(depth):null,events=e?[e]:[];
 const comparisonCentres=centres.map(p=>({...p,x:p.x+dx,y:p.y+dy,z:p.z+dz}));
 const practical={occupiedCount:2,seats:[{seatId:'p',priority:'primary',foundation:null,upperBass:e?{...e,hz:e.centreHz}:null},{seatId:'s',priority:'secondary',foundation:null,upperBass:null}],
   consistency:{occupied:{maxDb:spread,meanDb:spread/2,maxHz:101}},foundationShared:null,upperBassShared:null,
   findings:e?[{...e,hz:e.centreHz,seatIds:['p'],priorities:['primary'],region:'upperBass'}]:[]};
 return {quantity:4,evidenceKey:key,ready:true,isCurrent:current,planned:current,coordinates:comparisonCentres,comparisonCentres,
   familyLabel:'Front and rear wall pairs',fingerprint:'fixed',practical,primaryCancellations:events,
   preliminaryAcoustics:{primary:events,occupied:events,usefulOutputDb:output},
   recommendation:{status:qualified?'recommended':'not_recommended',evidence:{p19:{deviationDb:3},p20:{primary:{worstDb:pc},secondary:{worstDb:sc}},
   responseQuality:{primary:{worstDb:pr},secondary:{worstDb:sr}},failures:qualified?[]:[{parameter:'P20',group:'primary'}]}}};
}
const start=o=>fixture('start',{current:true,...o});
const alt=o=>fixture('four',o);
function renderCheck(options,expected,{input=context,previews,selectAlternate=false}={}){
 const original=JSON.stringify(options),r=advice(options,true);
 assert.deepEqual(new Set(marked(r)),new Set(expected));
 assert.equal(marked(r).length,1);
 assert.match(r.cards.get(expected[0]).commercialDescription,/^Recommended — /);
 let view;
 Renderer.act(()=>{view=Renderer.create(React.createElement(Cards,{...input,status:'complete',options,stage1Previews:previews,
   subwooferInstances:[],frontSubsCfg:{model:'SUB2-12'},rearSubsCfg:{model:'SUB2-12'},stage1Fingerprint:options[0].fingerprint,
   projectId:'test',versionId:'test',stage1CandidateCount:158}));});
 const card=k=>view.root.findByProps({'data-stage1-evidence-key':k});
 const endorsed=()=>view.root.findAllByProps({'data-stage1-endorsed':'true'}).map(c=>c.props['data-stage1-evidence-key']);
 const selected=()=>view.root.findAllByProps({'data-stage1-selected':'true'}).map(c=>c.props['data-stage1-evidence-key']);
 assert.deepEqual(new Set(endorsed()),new Set(expected));
 assert.deepEqual(selected(),[options[0].evidenceKey]);
 for(const o of options) {
  assert.equal(card(o.evidenceKey).props.style?.borderColor,expected.includes(o.evidenceKey)?'var(--brand-green)':undefined);
  const copy=r.cards.get(o.evidenceKey), commercial=copy?.commercialDescription;
  assert.equal(card(o.evidenceKey).findAllByProps({'data-stage1-benefit':'true'}).length,commercial?1:0);
  if(commercial) assert.equal(card(o.evidenceKey).findByProps({'data-stage1-benefit':'true'}).props.children,commercial);
  if(copy?.description) assert.ok(view.root.findByProps({'data-stage1-placement-evidence':'true'}).findAllByType('p').some(n=>n.props.children===copy.description));
  assert.doesNotMatch(JSON.stringify(card(o.evidenceKey).findAllByProps({'data-stage1-benefit':'true'}).map(n=>n.props.children)),/cancellation|Hz|qualification|target not met|optimisation is needed/i);
 }
 assert.equal(JSON.stringify(options),original);
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/Highlighted layouts are the strongest starting points/);
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/Equally suitable|Joint best|Comparable acoustic performance|Highest-ranked placement|Mathematically equivalent|Within positional tolerance/);
 if(previews) assert.ok(view.root.findAllByType('svg').length>=2);
 if(selectAlternate) {
  const button=card(options[1].evidenceKey).findByType('button');
  Renderer.act(()=>button.props.onClick());
  assert.deepEqual(selected(),[options[1].evidenceKey]);
  assert.deepEqual(new Set(endorsed()),new Set(expected));
  assert.match(card(options[1].evidenceKey).findByType('button').props.className,/bg-\[color:var\(--brand-green\)\]/);
 }
 view.unmount();
 return r;
}
for(const mm of [0,10,30,50,60]) test('A–E: '+mm+' mm, equivalent evidence, independent selection',()=>{
 const a=start(),b=alt({dx:mm/1000});
 b.comparisonCentres.reverse(); // different order / IDs have no bearing on physical pairing
 assert.equal(near(a,b),mm<=50);
 renderCheck([a,b],['start']);
});
test('exact three-dimensional distance and installation group bijection',()=>{
 const a=start();assert.equal(near(a,alt({dx:.03,dy:.04})),true);
 assert.equal(near(a,alt({dx:.04,dy:.04})),false);
 assert.equal(near(a,alt({dz:.051})),false);
 const b=alt();b.comparisonCentres[0]={...b.comparisonCentres[0],placement:'rear'};
 assert.equal(near(a,b),false);
 const c=alt();c.comparisonCentres[1]=c.comparisonCentres[0];assert.equal(near(a,c),false);
 assert.equal(near(a,{...b,comparisonCentres:null}),false);
});
test('F–H: within 50 mm is not a permission to ignore acoustic gain or loss',()=>{
 const a=start({depth:12,pr:5}),b=alt({dx:.01,depth:7,pr:2});
 assert.ok(near(a,b));renderCheck([a,b],['four']);
 renderCheck([start({pr:2,depth:7}),alt({dx:.01,pr:5,depth:12})],['start'],{selectAlternate:true});
});
test('I–J: identical limited options endorsed relatively, qualification preserved',()=>{
 const a=start({qualified:false,depth:7}),b=alt({dx:.01,qualified:false,depth:7});
 const r=renderCheck([a,b],['start']);
 assert.match(r.message,/further bass optimisation is needed/);
 for(const o of [a,b]){
  assert.equal(o.recommendation.status,'not_recommended');
  assert.match(r.cards.get(o.evidenceKey).description,/significant upper-bass cancellations remain/i);
 }
});
test('minor qualification boundary cannot alone force a move',()=>{
 const a=start({qualified:false,pc:2.01}),b=alt({dx:.01,pc:2});
 const r=renderCheck([a,b],['start']);
 assert.match(r.cards.get('start').description,/Further bass optimisation/i);
});
test('K: genuinely missing or mismatched evidence cannot earn an endorsement',()=>{
 const a=start(),b=alt({dx:.01});
 for(const variation of [{...b,ready:false},{...b,practical:null},{...b,fingerprint:'wrong'},{...b,preliminaryAcoustics:{...b.preliminaryAcoustics,occupied:null}}]){
  assert.equal(marked(advice([a,variation],true)).length,0);
 }
 assert.equal(marked(advice([a,b],false)).length,0);
});
test('new significant cancellation at another occupied seat is not practical sameness',()=>{
 const a=start({depth:7}),b=alt({dx:.01,depth:7});
 const newEvent={...event(7),seatId:'s',priority:'secondary'};
 b.preliminaryAcoustics.occupied=[...b.preliminaryAcoustics.occupied,newEvent];
 assert.ok(near(a,b));renderCheck([a,b],['start']);
});
function physicalOption(input,xyz,key,current=false){
 const o=evaluateCurrentDesign({context:input,centres:xyz});
 assert.ok(o?.ready);
 const comparisonCentres=xyz.map(({x,y,z})=>({x,y,z,placement:y<input.roomDims.lengthM/2?'front':'rear'}));
 assert.deepEqual(o.comparisonCentres,comparisonCentres,'exact physical centres from evaluated sources');
 return {...o,evidenceKey:key,isCurrent:current,planned:current};
}
function metrics(o){
 const e=o.recommendation.evidence;
 return {qualification:o.recommendation.status,primaryResponse:e.responseQuality.primary.worstDb,primary:e.p20.primary.worstDb,secondary:e.p20.secondary.worstDb,
   events:o.preliminaryAcoustics.occupied.filter(e=>e.scope==='seat'&&e.priority==='primary').map(({seatId,centreHz,depthDb,widthHz})=>({seatId,centreHz,depthDb,widthHz}))};
}
test('actual seven-seat reconstruction: exact 0/10/30/50 mm responses, graphs and honest endorsements',()=>{
 const initial=physicalOption(context,centres,'start',true);
 for(const mm of [0,10,30,50]){
  const xyz=centres.map(p=>({...p,x:p.x<2.5?p.x+mm/1000:p.x-mm/1000}));
  const b=physicalOption(context,xyz,'four');assert.ok(near(initial,b));
  const options=[initial,b];
  // Preserve the actual current / candidate response evidence in the graph.
  const previews=normalisePreviewsForDisplay(options.map(buildStage1PreviewFromQualification));
  assert.equal(previews.previews.length,2);
  const expected=['start'];
  const r=renderCheck(options,expected,{previews});
  if(mm===50) assert.match(r.cards.get('start').description,/Less pronounced upper-bass cancellations predicted at Primary seats/);
  console.log('ACTUAL seven-seat',mm+'mm',JSON.stringify({before:metrics(initial),after:metrics(b),endorsed:marked(r),copy:[...r.cards.values()],message:r.message}));
 }
});
test('actual Cinema A reconstruction: official generated coordinates and height changes including >50 mm',()=>{
 const input={roomDims:{widthM:5,lengthM:6,heightM:2.4,screenWidthM:2.794},rspPosition:{x:2.5,y:2.821,z:1.2},
  seatingPositions:[1.26,1.88,2.5,3.12,3.74].map((x,i)=>({id:'a'+i,x,y:2.85,z:1.2,priority:i>0&&i<4?'primary':'secondary'})),physicsOptions};
 const ctx=prepareStage1Context(input),sources=[0,1].flatMap(yNorm=>[.25,.75].map(xNorm=>({xNorm,yNorm})));
 const finalist=evaluateCandidate({id:'a-four',familyId:'C_FRONT_PAIR',sources},ctx,{pointsPerOctave:32,returnResponseEvidence:true,electronic:true});
 const o=buildStage1Option(finalist,4,'practical',ctx.fingerprint,input,{recommendationStatus:finalist.qualification.status==='qualifies'?'recommended':'not_recommended'});
 const xyz=sources.map(s=>stage1Installation(input.roomDims).centre(s));
 assert.deepEqual(o.comparisonCentres,xyz.map(p=>({...p,placement:p.y<3?'front':'rear'})));
 const a=physicalOption(input,xyz,'start',true);
 for(const mm of [50,60]){
  const b=physicalOption(input,xyz.map(p=>({...p,z:p.z+mm/1000})),'four');
  assert.equal(near(a,b),mm<=50);
  const options=[a,b],previews=normalisePreviewsForDisplay(options.map(buildStage1PreviewFromQualification));
  const r=renderCheck(options,['start'],{input,previews});
  console.log('ACTUAL Cinema A height',mm+'mm',JSON.stringify({before:metrics(a),after:metrics(b),endorsed:marked(r),copy:[...r.cards.values()]}));
 }
});

