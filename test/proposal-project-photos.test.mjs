import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPhoto} from '../base44/shared/proposalApproval/projectPhoto.js';
import {decisionAction,documentKey} from '../base44/shared/proposalApproval/documentDecision.js';
const p={id:'p',project_id:'a',account_id:'dealer',version_id:'design',status:'generated'};
const asset={id:'img',file_url:'library.jpg',project_id:'a',account_id:'dealer'};
test('shared project and correct version photos only',()=>{
 assert.ok(projectPhoto(asset,p));
 assert.ok(projectPhoto({...asset,scope:'version',version_id:'design'},p));
 for(const change of [{account_id:'other'},{project_id:'b'},{scope:'version',version_id:'b'},{usage:'do_not_use'},{category:'Plan'},{comparison_enabled:true},{seating_style:'lounge'},{asset_type:'technical_drawings'}])assert.equal(projectPhoto({...asset,...change},p),false);
});
test('project photo saves library URL only, refuses another project and stale revisions',async()=>{
 const v={document_sections:[]},layer={},record={...p};
 const api={entities:{Project:{get:async()=>({account_id:p.account_id})},ProposalAsset:{get:async()=>asset}},asServiceRole:{entities:{Proposal:{updateMany:async(q,m)=>Object.assign(record,m.$set),get:async()=>record}}}};
 const body={revision:await documentKey(p,v),action:'save_photo',slot:'slot-extra-overall_design',photo:{id:'img',source:'project',url:'ignored',x:50,y:50,zoom:1}};
 const run=()=>decisionAction({api,p:record,layer,v,body,access:{allowed:true,capabilities:{soundProof:true},user:{account_id:p.account_id}}});
 asset.project_id='b';assert.equal((await run()).status,403);
 asset.project_id='a';assert.equal((await run()).status,200);
 assert.equal(JSON.parse(record.photo_layout)[body.slot].url,'library.jpg');
 assert.equal((await run()).status,409);
});
