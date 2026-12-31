import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Renderer from 'react-test-renderer';
import Table from '@/components/room/bass/bda/Stage1ComparisonTable';
import Detail from '@/components/room/bass/bda/Stage1DetailedAnalysis';
import {buildLayoutCardCopy,bestAcousticLayoutKeys,layoutPlacementLabel} from '@/components/room/bass/bda/stage1LayoutCardCopy';
import {allowsStage1AutomaticPlacement} from '@/components/room/bass/stage1/stage1AutomaticPlacementPolicy';
import {runFullStage1Search} from '@/components/room/bass/stage1/stage1PlacementEngine';
import {prepareStage1Context,evaluateCandidate} from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import {buildStage1Recommendations, recommendationTarget} from '@/components/room/bass/bda/stage1RecommendationSelection';
import {isStage1CacheValid} from '@/components/room/bass/stage1/stage1PlacementPersistence';
import {evaluateCurrentDesign} from '@/components/room/bass/bda/currentDesignEvaluation';
import {stage1CandidateLibrary} from '@/components/room/bass/stage1/stage1CandidateLibrary';
import {DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions} from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import {STAGE1_CACHE_VERSION, STAGE1_FAMILY_POLICY_VERSION, STAGE1_PLACEMENT_ALGORITHM_VERSION} from '@/components/room/bass/stage1/stage1Constants';

const roomDims={widthM:5,lengthM:6,heightM:2.5};
const ctx={roomDims,rspPosition:{x:2.5,y:3.1,z:1.2},seatingPositions:[{id:'s1',x:1.9,y:3.1,z:1.2,priority:'primary'},{id:'s2',x:2.5,y:3.1,z:1.2,priority:'primary'},{id:'s3',x:3.1,y:3.1,z:1.2,priority:'secondary'}],physicsOptions};
const src = (points) => ({sources:points.map(([xNorm,yNorm])=>({xNorm,yNorm}))});
const uneven=src([[.25,0],[.75,1]]);
const mixed=src([[.25,0],[.75,0],[0,1],[1,1]]);
test('automatic geometry is mirrored independently at each wall, not by family label',()=>{
  for (const p of [src([[.25,0],[.75,0]]),src([[1/3,1],[2/3,1]]),src([[.5,0],[.5,1]]),mixed,src([[0,0],[1,0],[.333,1],[.667,1]]),src([[.15,1]])]) assert.ok(allowsStage1AutomaticPlacement(p,roomDims));
  assert.equal(allowsStage1AutomaticPlacement(uneven,roomDims),false);
  assert.equal(allowsStage1AutomaticPlacement(src([[.25,0],[.74,0],[0,1],[1,1]]),roomDims),false);
  // The manual Guide's broader catalogue is intentionally untouched.
  const catalogue=stage1CandidateLibrary(2,roomDims);
  assert.ok([...catalogue.existing,...catalogue.added].some(c=>!allowsStage1AutomaticPlacement(c,roomDims)));
  assert.equal(recommendationTarget({recommendationId:'old',recommendationFinalist:{id:'old',...uneven},finalists:[]}),null);
});
test('fresh real Stage 1 search admits only mirrored automatic pairs and evaluates front quarters/rear corners', async()=>{
  const prepared=prepareStage1Context(ctx); const seen=[];
  const pool={evaluate:async(candidate,options)=>{
    seen.push(candidate);
    assert.ok(allowsStage1AutomaticPlacement(candidate,roomDims),candidate.id);
    return evaluateCandidate(candidate,prepared,options);
  }};
  const {results}=await runFullStage1Search({...ctx,pool,recommendationQuantities:[2,4]});
  assert.ok(seen.some(c=>c.sources.length===4 && c.sources.some(s=>s.xNorm===.25&&s.yNorm===0) && c.sources.some(s=>s.xNorm===0&&s.yNorm===1)));
  const options=buildStage1Recommendations({status:'complete',fingerprint:prepared.fingerprint+'|rec:2,4',...results},ctx).filter(Boolean);
  assert.equal(options.length,2);
  for(const card of options) {assert.ok(card.ready);assert.ok(card.qualificationCurves);assert.equal(card.coordinates.length,card.quantity);}
});
test('old search identity refreshes independently of the installed asymmetric geometry',()=>{
  const cache={status:'complete',stage1_cache_version:STAGE1_CACHE_VERSION,placement_algorithm_version:'stage1-placement-v12-installed-geometry',family_policy_version:STAGE1_FAMILY_POLICY_VERSION,current_fingerprint:'stage1:v1:x|rec:2',two_sub_result:{status:'complete',finalists:[]}};
  assert.equal(isStage1CacheValid(cache,cache.current_fingerprint),false);
  assert.equal(isStage1CacheValid({...cache,placement_algorithm_version:STAGE1_PLACEMENT_ALGORITHM_VERSION},cache.current_fingerprint),true);
  const centres=[{x:1.1,y:.22,z:.9},{x:3.5,y:5.8,z:1.4}];
  const original=structuredClone(centres);
  const manual=evaluateCurrentDesign({context:ctx,centres});
  assert.ok(manual?.recommendation?.evidence);assert.deepEqual(centres,original);
  assert.deepEqual(manual.coordinates.map(({x,y,z})=>({x,y,z})),original);
});
const option=(key,quantity,p19,p20,sec,primary=p19,extra={})=>({evidenceKey:key,quantity,ready:true,familyLabel:'Boundary custom',coordinates:[],recommendation:{status:'recommended',evidence:{p19:{deviationDb:p19},p20:{primary:{worstDb:p20},secondary:{worstDb:sec}},responseQuality:{primary:{worstDb:primary}}}},...extra});
test('acoustic rank is identity-based, not quantity or cheaper preference; current best and ties are honest',()=>{
  const start=option('start',2,2,2,3,2,{isCurrent:true});
  const other=option('same-count',2,6,5,7);
  const four=option('four',4,5,3,5);
  assert.deepEqual(bestAcousticLayoutKeys([start,other,four]),['start']);
  assert.equal(buildLayoutCardCopy(start,[start,other,four],'four',true).badge,'Recommended placement');
  const tied=option('tie',4,2.1,2.1,3.1);
  assert.deepEqual(new Set(bestAcousticLayoutKeys([start,tied])),new Set(['start','tie']));
  assert.equal(bestAcousticLayoutKeys([start,{...other,ready:false}]).length,0);
  const clearly=option('best',2,1,1,2);
  assert.equal(buildLayoutCardCopy(clearly,[other,four,clearly],'four',true).badge,'Recommended placement');
});
test('placement advice is not a final performance verdict; a failed or severe-cancellation layout is never recommended',()=>{
  const start=option('start',4,2,12,13,15,{isCurrent:true});
  start.recommendation.status='not_recommended';
  const b=option('other',2,3,15,16,14);
  b.recommendation.status='not_recommended';
  assert.equal(buildLayoutCardCopy(start,[start,b],null,true).badge,'Highest-ranked placement');
  start.recommendation.status='recommended';
  assert.equal(buildLayoutCardCopy(start,[start,b],null,true,{nullMarkers:[{severe:true}]}).badge,'Highest-ranked placement');
  assert.equal(buildLayoutCardCopy(start,[start,b],null,true).badge,'Recommended placement');
});
test('descriptions are based on wall geometry and comparison keeps real values and failure state without repeated warnings',()=>{
  const coords=mixed.sources.map(({xNorm,yNorm})=>({x:xNorm*5,y:yNorm*6,placement:yNorm===0?'front':'rear'}));
  assert.equal(layoutPlacementLabel('Boundary custom',{coordinates:coords},roomDims),'Front quarters, rear corners');
  const a=option('start',2,9,3,7,9,{isCurrent:true});
  a.recommendation.status='not_recommended';a.recommendation.evidence.failures=[{parameter:'P19',group:'rsp'},{parameter:'P20',group:'secondary'}];
  const b=option('best',4,2,2,3);
  const view=Renderer.create(React.createElement(Table,{options:[a,b],roomDims,seatingPositions:ctx.seatingPositions}));
  const rows=view.root.findAll(n=>n.props['data-comparison-row']);
  assert.equal(rows.length,4);
  assert.ok(rows[0].findAllByType('td').some(n=>n.props['data-comparison-state']==='fail'));
  const json=JSON.stringify(view.toJSON());
  assert.ok(json.includes('±9 dB'));assert.ok(json.includes('±2 dB'));assert.ok(!json.includes('Outside design limit'));
  assert.ok(json.includes('font-semibold text-[color:var(--brand-green)]'));
  view.unmount();
});

test('comparison metrics are contained inside the existing closed acoustic analysis disclosure',()=>{
  const a=option('start',4,2,10,12,11,{isCurrent:true});
  const b=option('alternative',2,3,8,11,9);
  const view=Renderer.create(React.createElement(Detail,{options:[a,b],seatingPositions:ctx.seatingPositions,roomDims,comparisonTable:true}));
  const details=view.root.findByType('details');
  assert.equal(details.props.open,undefined);
  assert.equal(details.findAllByProps({'data-comparison-row':'rsp'}).length,1);
  assert.equal(details.findAll(n=>n.props['data-comparison-row']).length,4);
  view.unmount();
});
