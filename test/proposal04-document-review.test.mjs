import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {checkPassage,requestPassage} from '../base44/shared/proposalEdit/passageReview.js';
import {decisionAction,documentKey,hasDecision,matchPreview,validCrop,verifyCurrent} from '../base44/shared/proposalApproval/documentDecision.js';
import {photoBox} from '../src/components/proposal/export/photoGeometry.js';
import {holdPendingExport,peekPendingExport,clearPendingExport} from '../src/components/library/issuedDocument/pendingIssuedExportStore.js';

const p={id:'test',account_id:'account',project_id:'project',version_id:'v',title:'Proposal',client_brief:'Music',
 metadata:{brief_coverage_required:true},engineering_snapshot:{identity:{engineeringFingerprint:'eng'}},status:'generated',review_receipts:null,photo_layout:null};
const v={valid:true,image_revision:'images',generation_id:'generation',document_sections:[{section_type:'summary',title:'Summary',body:'Example',is_enabled:true,order_index:1}]};
const preview={engineering_snapshot:p.engineering_snapshot,rendered_sections:v.document_sections};
const user={id:'dealer'},access={allowed:true,capabilities:{soundProof:true},user:{account_id:p.account_id}};
const revision=await documentKey(p,v);
const approve={...preview,revision,action:'approve_document',pages:10,pdf_sha256:'a'.repeat(64)};
function sandbox(issued=false,controlled=false){
 const record=structuredClone(p);
 const api={entities:{Project:{get:async()=>({account_id:p.account_id,controlled_save:controlled})},ProjectVersion:{get:async()=>({project_id:'project',published_fingerprint:'eng'})}},
  asServiceRole:{entities:{ProjectAssetExport:{filter:async()=>issued?[{id:'issued'}]:[]},
   Proposal:{updateMany:async (condition,mutation)=>{if(Object.entries(condition).every(([k,val])=>record[k]===val))Object.assign(record,mutation.$set)},get:async()=>record}}}};
 return {record,act:(body,extra={})=>decisionAction({api,user,access,p:{...record},v,layer:{},body,...extra})};
}
test('one decision, exact revision, proof, approver and time, idempotent storage retry',async()=>{
 const {record,act}=sandbox();
 assert.equal((await act(approve)).status,200);
 assert.equal((await act(approve)).status,200);
 const rows=JSON.parse(record.review_receipts);
 assert.equal(rows.length,1);
 assert.equal(rows[0].pdf_sha256,approve.pdf_sha256);
 assert.equal(rows[0].approved_by,user.id);
 assert.ok(rows[0].approved_at);
 assert.ok(await hasDecision(record,v));
 assert.equal(await hasDecision(record,{...v,valid:false}),false);
});
for(const [label,extra] of Object.entries({issued:[true],controlled:[false,true]})){
 test(label+' cannot be changed through an owner action',async()=>{
  const {act}=sandbox(...extra);
  for(const action of ['save_photo','approve_document'])assert.equal((await act({...approve,action})).status,403);
 });
}
test('different dealer, missing proof, stale, mismatched content and engineering all refused',async()=>{
 const {act,record}=sandbox();
 assert.equal((await act(approve,{access:{...access,user:{account_id:'other'}}})).status,403);
 for(const diff of [{pages:0},{pdf_sha256:''},{revision:'stale'},{rendered_sections:[]},{engineering_snapshot:{}}])
 assert.equal((await act({...approve,...diff})).status,409);
 assert.equal(record.review_receipts,null);
 assert.equal(matchPreview(p,{...v,valid:false},preview).allowed,false);
 assert.equal(await verifyCurrent({ProjectVersion:{get:async()=>({project_id:'project',published_fingerprint:'changed'})}},p),false);
});
for(const [k,change] of Object.entries({copy:[{}, {document_sections:[{...v.document_sections[0],body:'Revised'}]}],order:[{}, {document_sections:[{...v.document_sections[0],order_index:2}]}],brief:[{client_brief:'Film'}],image:[{photo_layout:'{"cover":{"x":20}}'}],assets:[{},{image_revision:'diff'}],edit:[{},{edit_id:'e'}],evidence:[{engineering_snapshot:{}}]})){
 test('approval invalidated by '+k,async()=>{
 const record={...p,review_receipts:JSON.stringify([{revision}]),...change[0]};
 assert.equal(await hasDecision(record,{...v,...change[1]}),false);
 });
}
test('photographs use one scale and bounded crop, drawings remain complete',()=>{
 for(const [w,h] of [[2304,1536],[1300,2200],[490,490]])for(const [fw,fh] of [[794,1123],[651,360]])for(const x of [0,40,100]){
 const r=photoBox(w,h,fw,fh,'cover',x,50,1.05);
 assert.ok(Math.abs(r.width/r.height-w/h)<1e-9);
 assert.ok(r.width>=fw&&r.height>=fh&&r.left<=0&&r.top<=0);
 assert.ok(r.width+r.left>=fw-1e-6&&r.height+r.top>=fh-1e-6);
 const fit=photoBox(w,h,fw,fh,'contain');
 assert.ok(fit.width<=fw+1e-6&&fit.height<=fh+1e-6);
 }
 assert.throws(()=>photoBox(0,1,200,400));
 assert.equal(validCrop({x:40,y:50,zoom:1.05}),true);
 assert.equal(validCrop({x:160,y:50,zoom:1.05}),false);
});
test('bound context without private text or project details',()=>{
 const a=requestPassage('short','The original.','A fictional brief.',[{room:{},system:{format:'7.2.4'},screen:{display_label:'Projector'},secret:'PRIVATE'}]);
 assert.match(a.prompt,/A fictional brief/);assert.match(a.prompt,/7\.2\.4/);assert.doesNotMatch(a.prompt,/PRIVATE/);
 assert.equal(a.add_context_from_internet,false);
});
test('do not mistake listening across seats for a quantity assertion',()=>{
 assert.equal(checkPassage('Bass varies.','A note in one seat may sound lighter in another.'),'');
 assert.equal(checkPassage('Two rear subwoofers.','Two rear subwoofers support the score.'),'');
 for(const [a,b] of [['Two rear subwoofers.','Three rear subwoofers.'],['MIKRO Ci','EVOLVE 4-2'],['94 dBC','95 dBC'],['Music','Our wholesale price'],['Quiet','Guaranteed perfect bass'],['Quiet','My private comment'],['Quiet','Contact paul@example.test'],['Quiet','Hidden discount'],['Quiet','<b>Hello</b>'],['Quiet','Use the internal quote.']])assert.ok(checkPassage(a,b,['My private comment']));
});
test('separate revisions may share a filename only after verified registration releases the held PDF',()=>{
 const params={identity:{projectId:'p',documentType:'system_design_summary'},filename:'Cinema.pdf',blob:{}};
 const key=holdPendingExport(params);assert.throws(()=>holdPendingExport(params));assert.ok(peekPendingExport(key));
 clearPendingExport(key);assert.equal(holdPendingExport(params),key);clearPendingExport(key);
 const source=readFileSync('src/components/library/issuedDocument/recordIssuedExport.js','utf8');
 assert.match(source,/snapshot\?\.reviewedPdf && record\?\.id\)clearPendingExport\(pendingKey\)/);
});
test('actual proposal helpers join MIKRO Ci to its own layer and explain scored constraints',async()=>{
 const result=await build({stdin:{contents:"export {buildPackageRows} from './src/components/proposal/print/proposalPackAuthority.js';export {buildClientSummaryRows} from './src/components/proposal/keyPerformanceHighlightsAuthority.js';",resolveDir:process.cwd()},plugins:[{name:'offline',setup(b){b.onLoad({filter:/base44Client[.]js$/},()=>({contents:'export const base44={};'}))}}],alias:{'@':resolve('src')},bundle:true,platform:'node',format:'cjs',packages:'external',write:false,logLevel:'silent',jsx:'automatic'});
 const mod={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);const m=mod.exports;
 const system={configuration:{dolby_config:'7.2.4'},channel_layout:{subwoofer_count:2},product_roles:[{role:'overhead',model_label:'MIKRO Ci',model_key:'architect-mikro'}],products_selected_by_layer:{overheads:[{model:'MIKRO Ci',quantity:4}]}};
 assert.equal(m.buildPackageRows({system})[0].qty,4);
 system.products_selected_by_layer.overheads=[];
 assert.equal(m.buildPackageRows({system})[0].qty,null);
 const parameter_headlines=[2,12,13,14,16,17,18,19,20].map(id=>({parameter_id:id,formatted_value:id===13?'93 dBC':'44 Hz',limiting_speaker_group:'OH',level:[13,18].includes(id)?'FAIL':'L2'}));
 const rows=m.buildClientSummaryRows({system,rp22:{parameter_headlines}});
 assert.match(rows[1].result,/P13 FAIL/);assert.match(rows[1].gain,/overhead channels fall short/);
 assert.match(rows[3].result,/P18 FAIL/);assert.doesNotMatch(rows[3].gain,/deep extension/i);
});

