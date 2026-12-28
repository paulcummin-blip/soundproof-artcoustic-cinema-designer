import test from 'node:test';
import assert from 'node:assert/strict';
import { stage1CandidateLibrary } from '@/components/room/bass/stage1/stage1CandidateLibrary';
import { isApprovedStage1Arrangement, STAGE1_FAMILY_POLICY_VERSION } from '@/components/room/bass/stage1/stage1FamilyRegistry';
import { availableLayouts } from '@/components/room/bass/seatingGuide/layoutSelection';
import { classifyPlacementPracticality, classifyMovementPracticality } from '@/components/room/bass/best-layout/practicalPlacementAuthority';
import { recommendationTarget } from '@/components/room/bass/bda/stage1RecommendationSelection';
import { isStage1CacheValid } from '@/components/room/bass/stage1/stage1PlacementPersistence';
import { STAGE1_CACHE_VERSION, STAGE1_PLACEMENT_ALGORITHM_VERSION } from '@/components/room/bass/stage1/stage1Constants';
const roomDims={widthM:10.1,lengthM:9.3,heightM:2.78,screenWidthM:4.2};
const candidate=(id,ys)=>({id,sources:ys.map((yNorm,i)=>({xNorm:[.15,.35,.65,.85][i],yNorm}))});
const front=candidate('front',[0,0,0,0]), rear=candidate('rear',[1,1,1,1]), unbalanced=candidate('3-1',[0,0,0,1]), side=candidate('side',[0,.25,.75,1]), split=candidate('split',[0,0,1,1]);
test('Cable Smart: both search arms and installation authority reject every non-2/2 four-source layout',()=>{
  const lib=stage1CandidateLibrary(4,roomDims);
  assert.ok(lib.existing.length && lib.added.length);
  for(const c of [...lib.existing,...lib.added]) assert.equal(isApprovedStage1Arrangement(c.sources),true,c.id);
  for(const c of [front,rear,unbalanced,side]) assert.equal(lib.buildable(c),false);
  assert.equal(lib.buildable(split),true);
  assert.equal(availableLayouts(roomDims,4).length,9);
  assert.ok(availableLayouts(roomDims,4).every(x=>x.location==='both'));
});
test('legacy pinned one-wall winner cannot surface and old family-policy cache cannot be restored',()=>{
  assert.equal(recommendationTarget({recommendationId:front.id,recommendationFinalist:front,finalists:[front,split]}),null);
  assert.equal(recommendationTarget({recommendationId:split.id,recommendationFinalist:split,finalists:[split]}),split);
  const cache={stage1_cache_version:STAGE1_CACHE_VERSION,placement_algorithm_version:STAGE1_PLACEMENT_ALGORITHM_VERSION,family_policy_version:'stage1-family-policy-v4-open-front',status:'complete',current_fingerprint:'stage1:v1:x|rec:4',four_sub_result:{status:'complete',finalists:[]}};
  assert.equal(isStage1CacheValid(cache,cache.current_fingerprint),false);
  assert.notEqual(STAGE1_FAMILY_POLICY_VERSION,cache.family_policy_version);
});
test('actual position and movement authority forbids same-wall four and preserves ordinary two-sub choices',()=>{
  const coords=c=>c.sources.map(s=>({x:s.xNorm*roomDims.widthM,y:s.yNorm===0?.1375:roomDims.lengthM-.1375}));
  for(const c of [front,rear,unbalanced]){
    const coordinates=coords(c);
    assert.equal(classifyPlacementPracticality({coordinates,roomDims}).practical,false);
    assert.equal(classifyMovementPracticality({currentPositions:coordinates,coordinates,roomDims}).practical,false);
  }
  assert.equal(classifyPlacementPracticality({coordinates:coords(split),roomDims}).practical,true);
  assert.equal(classifyPlacementPracticality({coordinates:coords(front).slice(0,2),roomDims}).practical,true);
});
