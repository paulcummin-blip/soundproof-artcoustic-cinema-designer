import test from 'node:test';
import assert from 'node:assert/strict';
import {decisionAction,documentKey} from '../base44/shared/proposalApproval/documentDecision.js';
import {makePlacement} from '../src/components/proposal/images/proposalImagePlacementAuthority.js';
import {frameRatio,indexPhotoAnchors} from '../src/components/proposal/editor/flowPhotos.js';
import {photoBox} from '../src/components/proposal/export/photoGeometry.js';

const p={id:'draft',project_id:'room',account_id:'dealer',version_id:'v2',status:'generated'};
const v={document_sections:[{section_type:'system_design_summary'},{section_type:'key_performance_highlights'}]};
const shot={id:'image',source:'project',mode:'left',anchor:'system_design_summary-0',x:10,y:65,zoom:1.45};
function fixture(){
 const row={...p},asset={...p,id:'image',file_url:'sp-photo:private.jpeg'};
 const api={entities:{ProposalAsset:{get:async()=>asset},Project:{get:async()=>({account_id:p.account_id})}},
  asServiceRole:{entities:{Proposal:{get:async()=>row,updateMany:async(q,u)=>Object.assign(row,u.$set)}}}};
 const save=async(photo,slot='slot-flow-a',revision)=>decisionAction({api,p:row,v,layer:{},
   access:{allowed:true,capabilities:{soundProof:true},user:{account_id:p.account_id}},
   body:{action:'save_photo',photo,slot,revision:revision||await documentKey(row,v)}});
 return {save,asset,row,layout:()=>JSON.parse(row.photo_layout||'{}')};
}
test('position, crop and stable asset reference survive readback, move and removal',async()=>{
 const {save,row,layout}=fixture(),rev=await documentKey(row,v);
 for (const mode of ['full','left','right']){
  const photo={...shot,mode};
  assert.equal((await save({...photo,url:'blob:ignored'})).status,200);
  const entry=layout()['slot-flow-a'];
  for(const k of ['mode','x','y','zoom','anchor','id'])assert.equal(entry[k],photo[k]);
  assert.equal(entry.url,'sp-photo:private.jpeg');
 }
 assert.equal((await save(shot,'slot-flow-b')).status,409);
 assert.equal((await save({...shot,anchor:'system_design_summary-2'})).status,200);
 assert.equal(Object.keys(layout()).length,1);
 assert.equal((await save(null,'slot-flow-a',rev)).status,409);
 assert.equal((await save(null)).status,200);
 assert.deepEqual(layout(),{});
});
test('protect fixed sections, covers, invalid crop, drawings and dealer boundaries',async()=>{
 const {save,asset,layout}=fixture();
 for(const change of [{mode:'floating'},{zoom:3},{x:-1},{anchor:'key_performance_highlights-0'},{anchor:'overall_design-0'},{anchor:'system_design_summary--1'}])
  assert.equal((await save({...shot,...change})).status,409);
 assert.equal((await save(shot,'cover')).status,409);
 asset.category='Plan';assert.equal((await save(shot)).status,403);
 delete asset.category;asset.account_id='another';assert.equal((await save(shot)).status,403);
 assert.deepEqual(layout(),{});
});
test('original image may be hidden and restored without deleting the source',async()=>{
 const {save,layout,asset}=fixture();
 assert.equal((await save({removed:true},'slot-image')).status,200);
 assert.deepEqual(layout()['slot-image'],{removed:true});
 assert.equal((await save(null,'slot-image')).status,200);
 assert.deepEqual(layout(),{});
 assert.ok(asset.file_url);
});
test('no stretching or exposed edges at extreme zoom, orientations and focal points',()=>{
 for(const mode of ['full','left','right'])for(const [w,h] of [[300,1200],[1900,400],[800,800]])for(const x of [0,50,100])for(const z of [1,2]){
   const W=480,H=W/frameRatio(mode),r=photoBox(w,h,W,H,'cover',x,100-x,z);
   assert.ok(Math.abs(r.width/r.height-w/h)<1e-8);
   assert.ok(r.left<=1e-5&&r.top<=1e-5&&r.width+r.left>=W-1e-5&&r.height+r.top>=H-1e-5);
 }
});
test('uncaptioned plans and elevations cannot acquire a crop',()=>{
 for(const source of [{category:'Plan'},{category:'Elevation'},{asset_type:'technical_drawings'},{file_url:'file.svg?private'}]){
  const m=makePlacement({source});assert.equal(m.crop_protected,true);assert.equal(m.crop_allowed,false);
 }
});
test('identical copy has independent positions, with tables and non-narrative pages excluded',()=>{
 const paragraphs=['system_design_summary','system_design_summary','key_performance_highlights','overall_design'].map((name,i)=>({
   dataset:{},textContent:'Same',closest:s=>s==='[data-editorial-section]'?{dataset:{editorialSection:name}}:i===3?{}:null
 }));
 const map=indexPhotoAnchors({querySelectorAll:()=>paragraphs});
 assert.deepEqual([...map.keys()],['system_design_summary-0','system_design_summary-1']);
});
