import test from 'node:test';
import assert from 'node:assert/strict';
import {readCompleteDocument} from '../base44/shared/proposalEdit/readCompleteDocument.js';
import {documentKey} from '../base44/shared/proposalApproval/documentDecision.js';
import {completeFixture} from './fixtures/completeDocumentFixtures.mjs';
import {buildReportVisualContext} from '../base44/shared/reportDesignIntent/reportVisualContext.js';
import {readFileSync} from 'node:fs';
const f=completeFixture();
const p={...f.proposal,account_id:'owner',selected_version_ids:['a','b']};
const one={id:'1',project_id:p.project_id,account_id:p.account_id,scope:'project',file_url:'https://example.test/1.png',slot:'image_1',asset_type:'gallery'};
const two={...one,id:'2',slot:'image_2',file_url:'https://example.test/2.png'};
const wrong={...two,account_id:'other'};
const mixed=[one,wrong,{...two,project_id:'different'},{...two,account_id:null},{...two,scope:'version',version_id:'c'},{...two,scope:'version',version_id:null}];
async function approval(rows,queryCheck=()=>{}){
 const entities=Object.fromEntries(Object.entries({ProposalAsset:rows,ProposalSection:f.sections,ProposalGeneration:f.generationRecords,ProposalEdit:f.editRecords}).map(([n,items])=>[n,{filter:async q=>{if(n==='ProposalAsset')queryCheck(q);return items}}]));
 const v=await readCompleteDocument(entities,p);
 assert.equal(v.valid,true);
 return documentKey(p,v);
}
test('foreign, unowned and out-of-version images do not change a proposal decision',async()=>{
 const previous=await approval([one]);
 assert.equal(await approval(mixed),previous);
 assert.notEqual(await approval([one,two]),previous);
 assert.notEqual(await approval([{...one,updated_date:'later'}]),previous);
});
test('proposal reads are scoped to the owning account at the query too',async()=>{
 await approval([one],q=>assert.deepEqual(q,{project_id:p.project_id,account_id:p.account_id}));
});
import {readReportPhotos,withPrivatePhotos} from '../base44/shared/privatePhotoRead.js';
for(const paged of [false,true])test('report only receives matching rows with '+(paged?'paged':'array')+' reads',async()=>{
 const rows=await readReportPhotos({ProposalAsset:{filter:async q=>{
  assert.deepEqual(q,{project_id:p.project_id,account_id:p.account_id});
  return paged?{items:mixed}:mixed;
 }}},{id:p.project_id,account_id:p.account_id},'a');
 assert.deepEqual(rows,[one]);
 assert.deepEqual(buildReportVisualContext({assets:rows,versionId:'a'}).images.map(r=>r.id),[one.id]);
});
test('no parent owner means no image read',async()=>{
 let reads=0;
 assert.deepEqual(await readReportPhotos({ProposalAsset:{filter:async()=>{reads++;return mixed}}},{id:p.project_id},'a'),[]);
 assert.equal(reads,0);
});
test('normal and comparison report paths both scope references and resolve private images before the call',()=>{
 for(const path of ['base44/functions/previewReportNarrativeComparison/entry.ts','base44/shared/reportDesignIntent/buildReportDesignIntentAttempt.js']){
  const source=readFileSync(path,'utf8');
  assert.match(source,/await readReportPhotos\(/);
  assert.match(source,/invokeLLM: withPrivatePhotos\(/);
 }
});
test('comparison omits an ineligible image and keeps the public catalogue address unchanged',async()=>{
 const ref='sp-photo:'+'1'.repeat(24)+'.png';
 const project={id:p.project_id,account_id:p.account_id};
 const owner={...one,file_url:ref};
 const catalogue={...two,artcoustic_library_id:'library'};
 const request={file_urls:[ref,catalogue.file_url]};
 const send=withPrivatePhotos(async r=>r,async()=> 'data:image/png;base64,test',project,[owner,catalogue],'a');
 assert.deepEqual((await send(request)).file_urls,['data:image/png;base64,test',catalogue.file_url]);
 assert.equal(request.file_urls[0],ref);
 const wrongOwner=withPrivatePhotos(async r=>r,async()=> 'unexpected',project,[{...owner,account_id:'other'}],'a');
 await assert.rejects(wrongOwner(request),{imageStatus:404});
});
