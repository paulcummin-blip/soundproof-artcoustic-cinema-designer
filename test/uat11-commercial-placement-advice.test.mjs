import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Renderer from 'react-test-renderer';
import Cards from '@/components/room/bass/bda/Stage1LayoutCards';
import { buildCommercialPlacementAdvice as advice } from '@/components/room/bass/bda/stage1CommercialPlacementAdvice';
import { bestAcousticLayoutKeys } from '@/components/room/bass/bda/stage1LayoutCardCopy';
import { buildStage1PreviewFromQualification, normalisePreviewsForDisplay } from '@/components/room/bass/bda/stage1ResponseRecovery';
import { prepareStage1Context, evaluateCandidate } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { buildStage1Option } from '@/components/room/bass/bda/stage1RecommendationSelection';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';

const roomDims={widthM:5,lengthM:6,heightM:2.4};
const seatingPositions=[{id:'p',x:2.5,y:2.85,z:1.2,priority:'primary'},{id:'s',x:3.1,y:2.85,z:1.2,priority:'secondary'}];
const rspPosition={x:2.5,y:2.85,z:1.2};
const coords=q=>q===1?[{x:2.5,y:0,placement:'front'}]:[
  {x:1.25,y:0,placement:'front'},{x:3.75,y:0,placement:'front'},
  ...(q===4?[{x:1.25,y:6,placement:'rear'},{x:3.75,y:6,placement:'rear'}]:[])
];
const event=(depthDb=10)=>({scope:'seat',seatId:'p',priority:'primary',centreHz:45,startHz:38,endHz:52,widthHz:14,depthDb});
function option(key,quantity,{current=false,pr=3,pc=2,sc=3,sr=3,rsp=3,depth=0,qualified=true,output=0,spread=3}={}){
  const e=depth?event(depth):null;
  const practical={occupiedCount:2,seats:[{seatId:'p',priority:'primary',foundation:e?{...e,hz:e.centreHz}:null,upperBass:null},
    {seatId:'s',priority:'secondary',foundation:null,upperBass:null}],consistency:{occupied:{maxDb:spread,meanDb:spread/2,maxHz:45}},
    foundationShared:null,upperBassShared:null,findings:e?[{...e,hz:e.centreHz,seatIds:['p'],priorities:['primary'],region:'foundation'}]:[]};
  const events=e?[e]:[];
  return {evidenceKey:key,quantity,ready:true,isCurrent:current,planned:current,coordinates:coords(quantity),familyLabel:'Wall pair',
    fingerprint:'fixed',practical,primaryCancellations:events,preliminaryAcoustics:{primary:events,occupied:events,usefulOutputDb:output},
    recommendation:{status:qualified?'recommended':'not_recommended',evidence:{p19:{deviationDb:rsp},
      p20:{primary:{worstDb:pc},secondary:{worstDb:sc}},responseQuality:{primary:{worstDb:pr},secondary:{worstDb:sr}},
      failures:qualified?[]:[{parameter:'P20',group:'primary'}]}}};
}
const start=(o={})=>option('start',2,{current:true,...o});
const alt=(o={})=>option('four',4,o);
const endorsed=a=>[...a.cards].filter(([,c])=>c.endorsed).map(([k])=>k);
const copy=(a,k)=>a.cards.get(k)?.description||'';
const cases=[
  ['A current clearly better',start({pc:1,pr:2}),alt({pc:4,pr:5}),['start'],null],
  ['B same practical performance',start(),alt(),['start'],null],
  ['C marginal numerical gain',start(),alt({pr:2.8,pc:1.8,sc:2.8,rsp:1}),['start'],null],
  ['D meaningful Primary cancellation improvement',start({depth:12}),alt({depth:0}),['four'],/low-bass cancellations/],
  ['E meaningful consistency improvement',start({pc:4.5,spread:5}),alt({pc:1.5,spread:2}),['four'],/consistent bass predicted at Primary seats/],
  ['F material trade-off',start({pc:4.5}),alt({pc:1.5,pr:4.5}),['start'],/but individual Primary-seat response is less smooth/],
  ['G all limited',start({qualified:false,depth:18}),alt({qualified:false,depth:16}),['four'],/Significant low-bass cancellations remain/i],
];
for(const [name,a,b,expected,benefit] of cases) test(name+' — existing evidence, rendered endorsements and exact selection',()=>{
  const options=[a,b], snapshot=JSON.stringify(options);
  const result=advice(options,true);
  assert.deepEqual(new Set(endorsed(result)),new Set(expected));
  if(benefit) assert.match(copy(result,'four'),benefit);
  if(name.startsWith('G ')) {assert.match(result.message,/further bass optimisation is needed/);assert.equal(b.recommendation.status,'not_recommended');}
  assert.equal(JSON.stringify(options),snapshot,'presentation cannot alter engineering evidence');
  assert.equal(endorsed(result).length,1);
  assert.match(result.cards.get(expected[0]).commercialDescription,/^Recommended — /);
  const props={status:'complete',options,roomDims,seatingPositions,rspPosition,subwooferInstances:[],
    frontSubsCfg:{model:'SUB2-12'},rearSubsCfg:{model:'SUB2-12'},stage1Fingerprint:'fixed',
    projectId:'test',versionId:'test',stage1CandidateCount:158};
  let view;
  Renderer.act(()=>{view=Renderer.create(React.createElement(Cards,props));});
  const card=k=>view.root.findByProps({'data-stage1-evidence-key':k});
  const marked=()=>view.root.findAllByProps({'data-stage1-endorsed':'true'}).map(c=>c.props['data-stage1-evidence-key']);
  const selected=()=>view.root.findAllByProps({'data-stage1-selected':'true'}).map(c=>c.props['data-stage1-evidence-key']);
  assert.deepEqual(new Set(marked()),new Set(expected));
  assert.deepEqual(selected(),['start']);
  assert.equal(card('start').props.style?.borderColor,expected.includes('start')?'var(--brand-green)':undefined);
  assert.equal(card('four').props.style?.borderColor,expected.includes('four')?'var(--brand-green)':undefined);
  assert.match(card('start').findByType('button').props.className,/bg-\[color:var\(--brand-green\)\]/);
  // UAT-11B: the technical benefit/qualification remains in the collapsed
  // acoustic analysis, not on the main commercial cards.
  if(benefit) assert.match(JSON.stringify(view.root.findByProps({'data-stage1-placement-evidence':'true'}).findAllByType('p').map(n=>n.props.children)),benefit);
  for(const o of options) {
    const c=card(o.evidenceKey), commercial=result.cards.get(o.evidenceKey)?.commercialDescription;
    assert.equal(c.findAllByProps({'data-stage1-benefit':'true'}).length,commercial?1:0);
    if(commercial) assert.equal(c.findByProps({'data-stage1-benefit':'true'}).props.children,commercial);
    assert.doesNotMatch(JSON.stringify(c.findAllByProps({'data-stage1-benefit':'true'}).map(n=>n.props.children)),/cancellation|Hz|qualification|target not met|optimisation is needed/i);
  }
  assert.equal(view.root.findAllByProps({'data-stage1-placement-advice':'true'}).length,result.message?1:0);
  const json=JSON.stringify(view.toJSON());
  assert.doesNotMatch(json,/Highest-ranked placement|Best available layout|Equally suitable|Comparable acoustic performance|Could be improved/);
  assert.match(json,/Predicted placement response/);
  assert.doesNotMatch(json,/Highlighted layouts are the strongest starting points/);
  assert.match(json,/158/);
  Renderer.act(()=>card('four').findByType('button').props.onClick());
  assert.deepEqual(selected(),['four']);
  assert.deepEqual(new Set(marked()),new Set(expected));
  assert.match(card('four').findByType('button').props.className,/bg-\[color:var\(--brand-green\)\]/);
  assert.equal(card('start').findByType('button').props.children,'Select layout');
  view.unmount();
  console.log(name, JSON.stringify({endorsed:expected,copy:[copy(result,'start'),copy(result,'four')],message:result.message}));
});
test('missing or mismatched evidence cannot be represented as equal or recommended',()=>{
  const a=start(),b=alt();
  for(const missing of [{...b,practical:null},{...b,preliminaryAcoustics:null},{...b,ready:false},
    {...b,practical:{...b.practical,seats:b.practical.seats.map(s=>({...s,seatId:'different-'+s.seatId}))}}]){
    const result=advice([a,missing],true);
    assert.equal(endorsed(result).length,0);
    assert.match(result.message,/Complete the placement assessment/);
  }
  assert.equal(advice([a,b],false).cards.size,0);
});
test('RSP-only difference does not earn a change and same-quantity output protection still applies',()=>{
  const a=start({rsp:5}),b=option('same',2,{rsp:2,output:0});
  assert.deepEqual(endorsed(advice([a,b],true)),['start']);
  const loss={...b,preliminaryAcoustics:{...b.preliminaryAcoustics,usefulOutputDb:-2.1}};
  assert.deepEqual(endorsed(advice([a,loss],true)),['start']);
});
test('physical Cinema A reconstructed evidence: honest advice and actual renderable predictions',()=>{
  const seats=[1.26,1.88,2.5,3.12,3.74].map((x,i)=>({id:'a'+i,x,y:2.85,z:1.2,priority:i>0&&i<4?'primary':'secondary'}));
  const input={roomDims:{...roomDims,screenWidthM:2.794},rspPosition:{x:2.5,y:2.821,z:1.2},seatingPositions:seats,physicsOptions};
  const ctx=prepareStage1Context(input);
  const pair=(x,yNorm)=>[x,1-x].map(xNorm=>({xNorm,yNorm}));
  const options=[[2,pair(.23,0)],[4,[...pair(.25,0),...pair(.25,1)]]].map(([quantity,sources])=>{
    const f=evaluateCandidate({id:'qa-a-'+quantity,familyId:'C_FRONT_PAIR',sources},ctx,{pointsPerOctave:32,returnResponseEvidence:true,electronic:true});
    return buildStage1Option(f,quantity,'practical',ctx.fingerprint,input,{recommendationStatus:f.qualification.status==='qualifies'?'recommended':'not_recommended'});
  });
  options[0]={...options[0],isCurrent:true,planned:true};
  const before=JSON.stringify(options),rank=bestAcousticLayoutKeys(options);
  const result=advice(options,true);
  assert.equal(JSON.stringify(options),before);
  assert.deepEqual(bestAcousticLayoutKeys(options),rank);
  assert.equal(result.cards.size,2,'current physical evidence must be readable, not treated as missing');
  const previews=normalisePreviewsForDisplay(options.map(buildStage1PreviewFromQualification));
  assert.equal(previews.previews.length,2);
  let view;
  Renderer.act(()=>{view=Renderer.create(React.createElement(Cards,{...input,options,status:'complete',stage1Previews:previews,
    subwooferInstances:[],frontSubsCfg:{model:'SUB2-12'},rearSubsCfg:{model:'SUB2-12'},stage1Fingerprint:ctx.fingerprint,stage1CandidateCount:158}));});
  const marked=view.root.findAllByProps({'data-stage1-endorsed':'true'}).map(c=>c.props['data-stage1-evidence-key']);
  assert.deepEqual(new Set(marked),new Set(endorsed(result)));
  assert.ok(view.root.findAllByType('svg').length>=2);
  console.log('Cinema A reconstructed',JSON.stringify(options.map(o=>({quantity:o.quantity,status:o.recommendation.status,primary:o.recommendation.evidence.p20.primary.worstDb,secondary:o.recommendation.evidence.p20.secondary.worstDb,endorsement:result.cards.get(o.evidenceKey)}))));
  view.unmount();
});

test('UAT-11C: with a comparable smaller layout keep the current installation, flag a conditional simplification without a second endorsement',()=>{
  const current=option('current-four',4,{current:true,output:0});
  const smaller=option('smaller-two',2,{output:-5});
  const options=[current,smaller];
  const snapshot=JSON.stringify(options);
  const result=advice(options,true);
  assert.deepEqual(endorsed(result),['current-four']);
  assert.equal(result.simplerQuantity,2,'placement comparison is not a product-specific output verdict');
  assert.equal(result.cards.get('smaller-two').commercialDescription,'');
  let view,commits=0;
  Renderer.act(()=>{view=Renderer.create(React.createElement(Cards,{
    status:'complete',options,roomDims,seatingPositions,rspPosition,subwooferInstances:[],
    frontSubsCfg:{model:'SUB2-12'},rearSubsCfg:{model:'SUB3-12'},stage1Fingerprint:'fixed',
    projectId:'disposable-uat11c',versionId:'fixture',commitInstances:()=>{commits++}
  }));});
  const count=()=>view.root.findAllByProps({'data-stage1-endorsed':'true'}).length;
  assert.equal(count(),1);
  const note=view.root.findByProps({'data-stage1-simpler-opportunity':'true'});
  assert.match(note.props.children.join(''),/simpler installation may be possible with 2 subwoofers.*output and bass extension/);
  assert.equal(view.root.findAllByProps({'data-stage1-benefit':'true'}).length,1);
  const selected=()=>view.root.findAllByProps({'data-stage1-selected':'true'}).map(c=>c.props['data-stage1-evidence-key']);
  assert.deepEqual(selected(),['current-four']);
  const altCard=view.root.findByProps({'data-stage1-evidence-key':'smaller-two'});
  Renderer.act(()=>altCard.findByType('button').props.onClick());
  assert.deepEqual(selected(),['smaller-two']);
  assert.equal(count(),1);
  assert.equal(commits,0,'selection and endorsement never auto-apply');
  assert.equal(JSON.stringify(options),snapshot);
  assert.equal(advice([current,option('worse',2,{pr:6,pc:6,depth:12})],true).simplerQuantity,null);
  view.unmount();
});

test('UAT-11C: no starting layout, decide once; a smaller equivalent placement is a useful preliminary default',()=>{
  const smaller=option('two',2), larger=option('four',4,{pr:2.8,pc:1.8});
  const result=advice([larger,smaller],true);
  assert.deepEqual(endorsed(result),['two']);
  assert.equal(result.simplerQuantity,2);
  assert.match(result.cards.get('two').commercialDescription,/simpler starting layout/);
  assert.deepEqual(endorsed(advice([larger,option('one',1,{pr:7,pc:7})],true)),['four']);
});

test('UAT-11C: do not relocate cabinets solely for a negligible qualification boundary crossing',()=>{
  const current=option('start',4,{current:true,qualified:false,pc:6.01});
  const alternative=option('alt',4,{pc:6,qualified:true});
  const result=advice([current,alternative],true);
  assert.deepEqual(endorsed(result),['start']);
  assert.match(result.message,/further bass optimisation is needed/);
  assert.equal(current.recommendation.status,'not_recommended');
  assert.equal(alternative.recommendation.status,'recommended');
});
