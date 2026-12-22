import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { create, act } from 'react-test-renderer';
import { register } from 'node:module';
register('./_alias-loader.mjs', import.meta.url);
const { restoredFrontWides, currentRestoredWides } = await import('../src/components/room/placement/restoredFrontWides.js');
const { useFrontWideAutoPlacement } = await import('../src/components/room/rv/hooks/useFrontWideAutoPlacement.jsx');
const { matchesSelectionInputs } = await import('../base44/shared/publicationSelectionIdentity.js');

const project = { id:'test', _version_id:'v1', room_width:10, room_length:9, room_height:3, dolby_config:'9.1.6' };
const speakers = ['LW','RW'].map((role,i) => ({
  id:role, role, model:'evolve-6-3', position:{ x:i ? 9.949 : 0.051, y:3.35, z:1.2 }
}));
const version = {id:'v1', project_id:'test',version_name:'Test',design_state:{selected_speakers:speakers}};
const state = { activeVersionId:'v1', dolbyLayout:'9.1.6', roomDims:{widthM:10,lengthM:9,heightM:3}, restoredWides:restoredFrontWides(project,speakers) };
const accepted = list => matchesSelectionInputs(project,version,{report_snapshot:{report_project:{
  ...project,project_id:project.id,version_id:version.id,version_name:version.version_name,selected_speakers:list
}}});
function renderPlan(input,context) {
  let result = structuredClone(input);
  const zone = {medianY:2.88,yMin:2,yMax:4};
  function Plan(){
    useFrontWideAutoPlacement({
      restoredWides:currentRestoredWides(context), placedSpeakers:result,
      isAnyDraggingRef:{current:false},isDraggingFW:{current:false},fwOffsetRef:{current:{}},
      widthM:10,lengthM:9,frontWideZones:{status:'ok',left:zone,right:zone},
      getModelDimsM:()=>({widthM:0.2,depthM:0.082}),getCanonicalRole:r=>r,
      clamp:(v,lo,hi)=>Math.min(hi,Math.max(lo,v)),SIDE_ALLOW_OVERHANG:0.5,
      onSetSpeakers:fn=>{result=fn(result)}
    });
    return null;
  }
  let tree;
  act(()=>{tree=create(React.createElement(Plan))});
  act(()=>tree.unmount());
  return result;
}
test('saved initialised wides survive repeated Plan mounts and pass server selection',()=>{
  const result=renderPlan(renderPlan(speakers,state),state);
  assert.deepEqual(result,speakers);
  assert.equal(accepted(result),true);
  for(const index of [0,1]){
    const changed=structuredClone(result);
    changed[index].position.y=2.88;
    assert.equal(accepted(changed),false);
  }
});
test('new layout, resize, reflow and other versions keep automatic placement',()=>{
  for(const changes of [{restoredWides:null},{activeVersionId:'v2'},{dolbyLayout:'7.1.4'},{roomDims:{widthM:11,lengthM:9}},{aimFrontWidesAtMLP:true}]){
    const result=renderPlan(speakers,{...state,...changes});
    assert.equal(result[0].position.y,2.88);
    assert.equal(accepted(result),false);
  }
});
test('manual drag survives, replacement or missing coordinate does not inherit protection',()=>{
  const moved=structuredClone(speakers);
  moved[0].positionSource='user';
  moved[0].position.y=3.1;
  moved[1].id='replacement';
  const result=renderPlan(moved,state);
  assert.deepEqual(result[0],moved[0]);
  assert.equal(result[1].position.y,2.88);
  assert.equal(restoredFrontWides(project,[{...speakers[0],position:{x:0.1}}]),null);
});
