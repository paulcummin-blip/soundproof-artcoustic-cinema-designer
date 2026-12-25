import assert from 'node:assert/strict';
import test from 'node:test';
import {attempt} from './fixtures/proposalGenerationFixtures.mjs';
import {twoOptions} from './fixtures/proposalEvidenceFixtures.mjs';
import {validDraft} from './fixtures/proposalWriterFixtures.mjs';
import {composeWriterSectionBodies} from '../base44/shared/proposalWriter/writerSectionMapping.js';
import {documentKey,hasDecision,matchPreview} from '../base44/shared/proposalApproval/documentDecision.js';
import {readCompleteDocument} from '../base44/shared/proposalEdit/readCompleteDocument.js';

async function fixture(){
  const f=attempt({versions:twoOptions().slice(0,1),draft(input){
    const d=validDraft(input);
    d.sections.find(s=>s.section==='what_changes').text='The picture and sound belong together.';
    return d;
  }});
  assert.equal(f.validation.valid,true);
  const source={id:'source',project_id:'project',account_id:'dealer',proposal_type:'system_summary',
    status:'generated',version_id:'a',selected_version_ids:['a'],engineering_snapshot:{identity:{projectId:'project',versionId:'a'}}};
  const draft={...structuredClone(source),id:'draft',status:'draft',parent_proposal_id:'source',
    creation_request_id:'request',photo_layout:JSON.stringify({'slot-photo':{mode:'right',anchor:'system_design_summary-0',zoom:1,x:50,y:50}})};
  const gen={proposal_id:source.id,generation_id:'written',status:'valid_generated',project_id:source.project_id,
    account_id:source.account_id,gpt_output:f.output,gpt_input:f.writerInput,validation_result:f.validation,
    evidence_pack:f.pack,evidence_pack_fingerprint:f.pack.pack_fingerprint};
  const original=composeWriterSectionBodies({output:f.output,mode:'single'}).bodies.map((s,i)=>({
    proposal_id:source.id,id:'s'+i,body:s.html,section_type:s.section_type,title:s.section_type,order_index:i}));
  const rows=original.map((s,i)=>({...s,id:'d'+i,proposal_id:draft.id}));
  const edits=[],generations=[gen];
  const table=list=>({filter:async query=>list.filter(row=>Object.entries(query).every(([k,v])=>row[k]===v))});
  const db={Proposal:table([source,draft]),ProposalGeneration:table(generations),ProposalEdit:table(edits),
    ProposalAsset:table([]),ProposalSection:table([...rows,...original])};
  const checked=await readCompleteDocument(db,source);
  assert.equal(checked.valid,true,JSON.stringify(checked.errors).slice(0,450));
  source.review_receipts=JSON.stringify([{revision:await documentKey(source,checked),generation_id:gen.generation_id}]);
  return {rows,draft,source,edits,generations,read:()=>readCompleteDocument(db,draft)};
}
test('a saved layout revalidates the same wording without inheriting approval or modifying the original',async()=>{
  const {source,draft,read}=await fixture();
  const before=structuredClone(source),proof=await read();
  assert.equal(proof.valid,true);
  assert.deepEqual(source,before);
  assert.equal(await hasDecision(draft,proof),false);
  assert.ok(proof.document_sections.every(s=>s.proposal_id===draft.id));
  assert.ok(matchPreview(draft,proof,{rendered_sections:proof.document_sections,engineering_snapshot:draft.engineering_snapshot}).allowed);
  assert.deepEqual(proof,await read());
});
for(const [label,change] of Object.entries({
  account:x=>x.draft.account_id='elsewhere',project:x=>x.draft.project_id='elsewhere',
  engineering:x=>x.draft.engineering_snapshot.changed=true,brief:x=>x.draft.client_brief='New',
  wording:x=>x.rows[0].body+=' Extra',order:x=>x.rows[0].order_index=44,
  metadata:x=>x.rows[0].metadata={layout:'changed'},
  versions:x=>x.draft.selected_version_ids=['a','b'],
  receipt:x=>x.source.review_receipts=JSON.stringify([{revision:'wrong',generation_id:'written'}]),
  stale:x=>x.source.title='Changed',unapproved:x=>x.source.review_receipts=null,
  failed:x=>x.generations.push({proposal_id:x.draft.id,generation_id:'bad',status:'validation_failed'}),
  edit:x=>x.edits.push({proposal_id:x.draft.id,edit_id:'bad',validation_status:'needs_human_review'})
})) test('blocks photo copy with mismatched or missing evidence – '+label,async()=>{
  const x=await fixture();change(x);assert.equal((await x.read()).valid,false);
});

test('failure messages distinguish the blocked copy from its source without leaking dealer data',async()=>{
  const x=await fixture();
  const original=x.source.review_receipts;
  x.source.review_receipts=null;
  const missing=await x.read();
  assert.equal(missing.valid,false);
  assert.match(missing.blocked_reason,/unavailable/);
  x.source.review_receipts=original;
  x.draft.account_id='other';
  const inaccessible=await x.read();
  assert.equal(inaccessible.blocked_reason,missing.blocked_reason);
  x.draft.account_id=x.source.account_id;
  x.source.title='Changed';
  const stale=await x.read();
  assert.equal(stale.valid,false);
  assert.match(stale.blocked_reason,/since approval/);
  x.rows[0].body+=' Edited text';
  const changed=await x.read();
  assert.equal(changed.valid,false);
  assert.match(changed.blocked_reason,/sections in this copy/);
  assert.ok(changed.errors.some(e=>e.code==='copy_not_valid'));
  assert.equal(matchPreview(x.draft,changed,{rendered_sections:changed.document_sections,engineering_snapshot:x.draft.engineering_snapshot}).allowed,false);
  x.draft.client_brief='A different brief';
  assert.match((await x.read()).blocked_reason,/design or brief/);
});

test('an absent table and its empty schema default match without dropping populated rows',async()=>{
  const x=await fixture();
  for(const row of x.rows) row.metadata={comparison_versions:[],highlight_rows:[],comparison_rows:[]};
  const checked=await x.read();
  assert.equal(checked.valid,true);
  assert.equal(await hasDecision(x.draft,checked),false);
  for(const name of ['comparison_rows','comparison_versions','highlight_rows']){
    x.rows[0].metadata[name]=[{key:'extra'}];
    assert.equal((await x.read()).valid,false);
    x.rows[0].metadata[name]=[];
  }
  x.rows[0].metadata.other=[];
  assert.equal((await x.read()).valid,false);
});

import {sourcePhotoHistory} from '../base44/shared/proposalEdit/sourcePhotoHistory.js';
import {digest} from '../base44/shared/proposalApproval/documentDecision.js';
test('a sample restoration can reconstruct a prior timestamp only for the complete unchanged restored record',async()=>{
  const project={id:'project',account_id:'dealer',is_sample:true};
  const source={project_id:project.id,account_id:project.account_id};
  const db={Project:{get:async()=>project}};
  const row={...source,id:'detail',file_url:'photo',caption:'Caption',is_sample:true,updated_date:'2026-06-03T01:00:00.000000'};
  const at='2026-06-02T01:00:00Z', old='2026-06-01T01:00:00.000000';
  const dates={[await digest(row)]:old};
  const history=(change={},when=at)=>sourcePhotoHistory(db,source,[{...row,...change}],when,dates);
  assert.deepEqual(await history(),[{...row,updated_date:old}]);
  for (const patch of [{id:'other'},{caption:'Other'},{file_url:'other'},{is_sample:false},{updated_date:'2026-06-04T01:00:00.000000'}])
    assert.equal(await history(patch),null);
  assert.equal(await history({},'2026-06-04T00:00:00Z'),null);
  assert.equal(await history({},'2026-05-25T00:00:00Z'),null);
  assert.equal(await history({},'not a date'),null);
  project.is_sample=false;
  assert.equal(await history(),null);
  project.is_sample=true;
  project.account_id='another';
  assert.equal(await history(),null);
});
