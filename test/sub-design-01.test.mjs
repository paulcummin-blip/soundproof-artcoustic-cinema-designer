import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import Cards from '@/components/room/bass/bda/Stage1LayoutCards';
import Graph from '@/components/room/bass/bda/Stage1ResponseGraph';
import {evaluateCurrentDesign} from '@/components/room/bass/bda/currentDesignEvaluation';
import {compareDesigns,compareWithDesign} from '@/components/room/bass/bda/currentDesignAdvice';
import {buildLayoutCardCopy} from '@/components/room/bass/bda/stage1LayoutCardCopy';
import {designGeometry,matchingDesign} from '@/components/room/bass/bda/currentDesignGeometry';
import {prepareStage1Context,evaluateCandidate} from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import {STAGE1_REFINEMENT_POINTS_PER_OCTAVE as ppo} from '@/components/room/bass/stage1/stage1Constants';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {buildStage1Option} from '@/components/room/bass/bda/stage1RecommendationSelection';
import {prepareStandardGuideArrangement} from '@/components/room/bass/seatingGuide/discoveryApply';
const settings={enabled:true,quantity:2,picks:{2:{location:'front',front:'quarter'}}};
function setup(widthM,lengthM,heightM){
 const roomDims={widthM,lengthM,heightM};
 const rspPosition={x:widthM/2,y:lengthM*.48,z:1.2};
 const seatingPositions=[-2,-1,0,1,2].map(n=>({...rspPosition,id:'s'+n,x:widthM/2+n*.6,priority:Math.abs(n)===2?'secondary':'primary'}));
 const context={roomDims,rspPosition,seatingPositions,physicsOptions};
 const state={roomDims,subwooferInstances:[],subwooferInstancesStatus:'valid',isProjectHydrationReady:true};
 const ctx=prepareStage1Context(context);
 const adi=(pairs,id)=>{
  const candidate={id,familyId:id,sources:pairs.map(([xNorm,yNorm])=>({xNorm,yNorm}))};
  const r=evaluateCandidate(candidate,ctx,{pointsPerOctave:ppo,returnResponseEvidence:true,electronic:true});
  return buildStage1Option(r,pairs.length,'practical',ctx.fingerprint,context,{});
 };
 return {context,state,ctx,adi};
}
for(const dims of [[5,6,2.4],[5.5,7.2,2.7],[6.5,8,2.7]])test('Same input, identical curves and qualification '+dims,()=>{
 const {context,state,adi}=setup(...dims);
 const match=adi([[.25,0],[.75,0]],'front');
 const {centres}=designGeometry(state,settings,physicsOptions);
 const current=evaluateCurrentDesign({context,centres});
 assert.deepEqual(current.qualificationCurves,match.qualificationCurves);
 assert.deepEqual(current.recommendation.evidence,match.recommendation.evidence);
 assert.equal(matchingDesign(centres,[match],state.roomDims),match);
 assert.equal(compareDesigns({...match,isCurrent:true},[match],context.seatingPositions).ordered.length,1);
 const kept=prepareStandardGuideArrangement({sources:centres},[],state.roomDims);
 assert.ok(kept.valid,kept.reason);
 assert.deepEqual(designGeometry({...state,subwooferInstances:kept.instances},settings,physicsOptions).centres,centres);
 assert.equal(designGeometry(state,{enabled:false},physicsOptions),null);
 assert.deepEqual(state.subwooferInstances,[]);
});
test('Installed geometry wins over guide preferences and captures individual heights, excluding disabled sources',()=>{
 const {context,state}=setup(5,6,2.4);
 const subwooferInstances=[.4,1,1.25].map((bottomHeightM,i)=>({id:'sub'+i,legacyGroup:'front',position:{x:1.2,y:.2},model:'SUB3-12',orientation:'vertical',bottomHeightM,enabled:i<2}));
 const {centres,planned}=designGeometry({...state,subwooferInstances},settings,physicsOptions);
 assert.equal(planned,false);assert.equal(centres.length,2);assert.notEqual(centres[0].z,centres[1].z);
 const distinct=evaluateCurrentDesign({context,centres});
 const stacked=evaluateCurrentDesign({context,centres:[centres[0],centres[0]]});
 assert.notDeepEqual(distinct.qualificationCurves.rsp,stacked.qualificationCurves.rsp);
});
test('Advice uses raw evidence for marginal changes, secondary benefit and primary protection',()=>{
 const layout=(p,s)=>({ready:true,quantity:2,recommendation:{status:'recommended',evidence:{p19:{deviationDb:3},responseQuality:{primary:{worstDb:4}},p20:{primary:{worstDb:p},secondary:{worstDb:s}}}}});
 const c=layout(4,5);
 assert.equal(compareWithDesign(c,layout(2.01,5)).better,false);
 assert.equal(compareWithDesign(c,layout(2,5)).better,true);
 assert.equal(compareWithDesign(c,layout(4,2)).better,true);
 assert.equal(compareWithDesign(c,layout(5,2)).better,false);
});
test('Card copy credits a measured benefit but never invents a gain for the installed design',()=>{
 const option=(key,p)=>({evidenceKey:key,ready:true,quantity:2,recommendation:{status:'recommended',evidence:{p19:{deviationDb:3},p20:{primary:{worstDb:p},secondary:{worstDb:5}}}}});
 const current={...option('current',4),isCurrent:true};
 const tied=compareDesigns(current,[option('tied',3.9)],[]);
 assert.equal(buildLayoutCardCopy(current,tied.ordered,tied.preferredKey,true).description,'No clear acoustic improvement from the alternatives.');
 assert.equal(buildLayoutCardCopy(current,tied.ordered,tied.preferredKey,true).badge,'Joint best available');
 assert.equal(buildLayoutCardCopy(tied.ordered[1],tied.ordered,tied.preferredKey,true).description,'');
 const better=compareDesigns(current,[option('better',2)],[]);
 assert.deepEqual(buildLayoutCardCopy(better.ordered[1],better.ordered,better.preferredKey,true),{
  badge:'Best acoustic performance', description:'Greater consistency at Primary seats.'
 });
 assert.deepEqual(buildLayoutCardCopy(current,better.ordered,better.preferredKey,false),{});
});

test('Four distinct cards, one shared scale, both groups, same-count alternative, no writes on browse or cancel',async()=>{
 const {context,state,ctx,adi}=setup(5,6,2.4);
 const options=[adi([[0,0]],'corner'),adi([[.25,1],[.75,1]],'rear'),adi([[.25,0],[.75,0],[.25,1],[.75,1]],'four')];
 const {centres}=designGeometry(state,settings,physicsOptions);
 const subwooferInstances=prepareStandardGuideArrangement({sources:centres},[],state.roomDims).instances;
 const before=structuredClone(subwooferInstances);
 globalThis.Worker=class {postMessage(data){this.onmessage({data:evaluateCurrentDesign(data)});}terminate(){}};
 let writes=0,view;
 await act(async()=>{view=Renderer.create(React.createElement(Cards,{...context,options,subwooferInstances,designState:{...state,subwooferInstances},status:'complete',stage1Fingerprint:ctx.fingerprint+'|rec:1,2,4',stage1Previews:{comparisonContext:context},commitInstances:()=>writes++}));});
 const cards=view.root.findAll(n=>n.props['data-stage1-card-quantity']);
 assert.deepEqual(cards.map(n=>n.props['data-stage1-card-quantity']),[2,1,2,4]);
 assert.ok(JSON.stringify(view.toJSON()).includes('Starting layout'));
 assert.equal(view.root.findAll(n=>n.props['data-comparison-row']==='primary')[0].findAllByType('td').length,4);
 const graphs=view.root.findAllByType(Graph).filter(n=>n.props.preview);
 assert.ok(graphs.length>=4);
 assert.equal(new Set(graphs.map(n=>n.props.yMin+','+n.props.yMax)).size,1);
 assert.equal(graphs[0].props.preview.primaryCount,3);
 assert.equal(graphs[0].props.preview.secondaryCount,2);
 const click=label=>act(()=>cards[2].findAllByType('button').find(n=>n.children.join('')===label).props.onClick());
 click('Select layout');
 assert.equal(view.root.findAll(n=>n.props['data-stage1-selected']==='true').length,1);
 assert.equal(cards[2].props['data-stage1-selected'],'true');
 click('Selected');
 assert.equal(cards[0].props['data-stage1-selected'],'true');
 assert.equal(writes,0);assert.deepEqual(subwooferInstances,before);
 act(()=>view.unmount());
});

import {useGuideSettings} from '@/components/room/bass/seatingGuide/guideStore';
test('Guide-only front pair requires confirmation, then applies its exact centres once',async()=>{
 const {context,state,ctx,adi}=setup(10.1,9.3,2.78);
 const options=[adi([[0,0]],'corner'),adi([[.25,1],[.75,1]],'rear'),adi([[.25,0],[.75,0],[.25,1],[.75,1]],'four')];
 const intended=designGeometry(state,settings,physicsOptions).centres;
 globalThis.Worker=class {postMessage(data){this.onmessage({data:evaluateCurrentDesign(data)});}terminate(){}};
 let view,update;
 const writes=[];
 function Guide(){[,update]=useGuideSettings();return null;}
 let guide;
 act(()=>{guide=Renderer.create(React.createElement(Guide));});
 act(()=>update(settings));
 await act(async()=>{view=Renderer.create(React.createElement(Cards,{...context,options,subwooferInstances:[],designState:state,status:'complete',stage1Fingerprint:ctx.fingerprint+'|rec:1,2,4',stage1Previews:{comparisonContext:context},commitInstances:list=>writes.push(list)}));});
 const card=view.root.findAll(n=>n.props['data-stage1-card-quantity'])[0];
 const click=label=>act(()=>card.findAllByType('button').find(n=>n.children.join('')===label).props.onClick());
 click('Select layout');assert.equal(writes.length,0);
 click('Apply 2-sub layout');assert.equal(writes.length,1);
 assert.deepEqual(designGeometry({...state,subwooferInstances:writes[0]},settings,physicsOptions).centres,intended);
 act(()=>{view.unmount();guide.unmount();});
});