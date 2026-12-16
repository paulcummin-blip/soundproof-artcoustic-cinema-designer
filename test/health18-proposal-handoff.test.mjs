import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveSections} from '../base44/shared/proposalGenerationPrompts.js';
import {mergeHighlightRows} from '../base44/shared/engineeringSnapshotEvidence.js';

test('stored section types and highlights can represent the complete writer output',()=>{
  const schema=JSON.parse(readFileSync('base44/entities/ProposalSection.jsonc','utf8')).properties;
  for(const section of resolveSections('system_summary'))assert.ok(schema.section_type.enum.includes(section.type),section.type);
  const fields=schema.metadata.properties.highlight_rows.items.properties;
  for(const key of Object.keys(mergeHighlightRows([{key:'k',area:'a',result:'r'}],null)[0]))assert.ok(fields[key],key);
  assert.ok(fields.what_you_hear);
});

test('shared handoff uses one scoped read, denying wrong or missing proof with no owner fallback',async()=>{
  const source=readFileSync('src/components/proposal/wizard/proposalHandoffAuthority.js','utf8')
    .replace(/^import .*$/gm,'').replace('export default confirmProposalSectionsSaved;','').replace('export async','async');
  let reads=0,ownerReads=0,unavailable=false;
  const scope={project_id:'p',version_id:'v',account_id:'a'};
  const proposal={id:'q',...scope,selected_version_ids:['v'],proposal_type:'system_summary',status:'generated'};
  const sections=resolveSections('system_summary').map(({type},i)=>({...scope,proposal_id:'q',section_type:type,order_index:i}));
  const confirm=new Function('base44',source+';return confirmProposalSectionsSaved;')({
    functions:{invoke:async(name,body)=>{
      reads++;
      assert.equal(name,'readSharedProposalDocument');
      assert.deepEqual(body,{project_id:'p',version_id:'v',proposal_id:'q'});
      if(unavailable)throw {status:503};
      return {data:{proposal,sections}};
    }},
    entities:{Proposal:{get:async()=>{ownerReads++;return proposal}},ProposalSection:{filter:async()=>sections}}
  });
  const check=()=>confirm('q',{projectId:'p',versionId:'v'});
  assert.equal((await check()).ok,true);assert.equal(reads,1);
  for(const [row,key,value] of [[proposal,'id','other'],[proposal,'status','generating'],[proposal,'version_id','old'],
    [sections[1],'account_id','another'],[sections[1],'proposal_id','different'],[sections[1],'order_index',0]]){
    const prior=row[key];row[key]=value;assert.equal((await check()).ok,false);row[key]=prior;
  }
  unavailable=true;assert.equal((await check()).ok,false);assert.equal(ownerReads,0);
  assert.equal((await confirm('q')).ok,true);assert.equal(ownerReads,1);
});
