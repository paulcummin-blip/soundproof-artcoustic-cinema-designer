#!/usr/bin/env bash
# Use only in-memory tables with the production projectSharePilot handler.
set -euo pipefail
(sed '/^\/\/ ── Switch off/,$d;s|\.\./base44|./base44|' test/share-step2-stored-editing.test.mjs; cat <<'END'
import { digestOf, DOCUMENT_WRITE } from './base44/shared/engineeringWriteOutcome.mjs';
const p = row('Project','pD2');
const v = row('ProjectVersion','vD2');
p.controlled_save=true;
Object.assign(v,{controlled_save:true,version_number:1,version_name:'Original',published_fingerprint:'fp',published_at:'pub'});
const phase={project_id:p.id,account_id:D2,version_id:v.id};
const citation={version_id:v.id,project_report_snapshot_id:'snap'};
const old={...phase,creation_request_id:'r',proposal_type:'system_summary',selected_version_ids:[v.id],
 title:'Fictional household',status:'generating',narrative_goal:'cinema',client_brief:'family',
 engineering_snapshot:{identity:{projectId:p.id,versionId:v.id,engineeringFingerprint:'fp'},report_evidence:citation},
 metadata:{source_identity:{project_id:p.id,version_id:v.id,version_label:'Version 1 - Original',
 engineering_fingerprint:'fp',published_at:'pub'},report_evidence:[citation]},document_operation_id:'op'};
const stored={...old,id:'header',created_date:'t',updated_date:'t',metadata:{word_count:'standard',
 language:'en-GB',tone:'professional',selected_versions:[]}};
db.Proposal=table([stored]);db.ProposalSection=table([]);db.ProposalGeneration=table([]);
db.MonitoredOperation=table([{...phase,operation_type:'proposal_generation',operation_id:'r',state:'failed',current_stage:'preparing_evidence'}]);
const g=grant();
const write={entity:DOCUMENT_WRITE,cacheEntity:'Proposal',op:'create',projectId:p.id,versionId:v.id,
 accountId:D2,fields:Object.keys(old),digest:await digestOf(old)};
Object.assign(g,{revision:10,fence:4,holder:{actor:PAUL,session:'old',expiresAt:10,fence:4},
 pending:{actor:PAUL,id:'op',admittedAt:1,fence:4,plan:{writes:[write]}}});
const update=db.ProjectSharePilotGrant.updateMany;
db.ProjectSharePilotGrant.updateMany=async(q,u)=>{
 if('pending.id' in q){assert.equal(g.pending?.id,q['pending.id']);delete q['pending.id'];}
 return update(q,u);
};
const holder={...P,action:'holder'};
const original=await call(PAUL_S,holder);
assert.equal(original.data.receipt_protocol,2);
assert.equal(original.data.verify_proposal_operation,'op');
assert.equal((await call(D2_S,holder)).data.verify_proposal_operation,undefined);
const recover={...P,action:'recover',save_id:'op'};
assert.equal((await call(D2_S,recover)).status,403);
assert.equal((await call(PAUL_S,{...recover,save_id:'different'})).status,409);
stored.title='changed';
assert.equal((await call(PAUL_S,recover)).status,409);
assert.equal(g.revision,10);assert.equal(g.pending.id,'op');
stored.title=old.title;
const result=await call(PAUL_S,recover);
assert.equal(result.status,200,JSON.stringify(result.data));
assert.equal(g.pending,null);assert.equal(g.holder,null);assert.equal(g.revision,11);
assert.equal((await call(PAUL_S,holder)).data.unresolved_save,false);
assert.equal((await call(PAUL_S,{...P,action:'acquire',session:'new'})).status,200);
assert.ok(g.fence>4);
assert.equal((await call(D2_S,{...P,action:'acquire',session:'other'})).status,409);
assert.equal(db.Proposal.rows.length,1);assert.equal(stored.status,'generating');
console.log('PASS: exact header, original actor, expiry, unchanged proof, fresh lease, exclusion, no draft mutation');
END
) | node --input-type=module
