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
import { publicationIntent } from './base44/shared/engineeringPublicationCompatibility.js';
const pub={engineering_fingerprint:'fp',published_at:'pub',provenance:{
  engineering_inputs_fingerprint:'scope',report_facts_fingerprint:'facts'},report_snapshot:{design:'x'}};
const cache={id:'cache',...phase,engineering_publications:{fp:pub}};
db.ProjectAnalysisCache=table([cache]);
const g=grant();
const write={entity:'EngineeringPublication',projectId:p.id,versionId:v.id,accountId:D2,
  revision:v.updated_date,fingerprint:'fp',intent:publicationIntent(pub)};
Object.assign(g,{revision:10,fence:4,holder:{actor:PAUL,session:'old',expiresAt:10,fence:4},
 pending:{actor:PAUL,id:'op',admittedAt:1,fence:4,plan:{writes:[write]}}});
const update=db.ProjectSharePilotGrant.updateMany;
db.ProjectSharePilotGrant.updateMany=async(q,u)=>{
 if('pending.id' in q){assert.equal(g.pending?.id,q['pending.id']);delete q['pending.id'];}
 return update(q,u);
};
const holder={...P,action:'holder'};
const recover={...P,action:'recover',save_id:'op'};
const result=await call(PAUL_S,holder);
assert.equal(result.data.verify_publication_operation,'op',JSON.stringify(result.data));
assert.equal((await call(D2_S,holder)).data.verify_publication_operation,undefined);
assert.equal((await call(D2_S,recover)).status,403);
assert.equal((await call(PAUL_S,{...recover,save_id:'different'})).status,409);
for(const [obj,key,bad] of [[pub.report_snapshot,'design','changed'],[pub.provenance,'report_facts_fingerprint','changed'],
 [pub.provenance,'engineering_inputs_fingerprint','changed'],[v,'published_fingerprint','other'],[v,'published_at','other'],
 [cache,'account_id','other'],[cache,'version_id','other'],[g.holder,'expiresAt',Date.now()+60000],
 [g.pending,'fence',2],[write,'accountId','wrong'],[write,'intent',null],[write,'entity','ProjectVersion']]){
 const prev=obj[key];obj[key]=bad;
 assert.notEqual((await call(PAUL_S,recover)).status,200,key);
 assert.equal(g.revision,10);assert.equal(g.pending.id,'op');obj[key]=prev;
}
const settled=await call(PAUL_S,recover);
assert.equal(settled.status,200,JSON.stringify(settled.data));
assert.equal(g.pending,null);assert.equal(g.holder,null);assert.equal(g.revision,11);
assert.equal((await call(PAUL_S,holder)).data.unresolved_save,false);
assert.equal((await call(PAUL_S,{...P,action:'acquire',session:'new'})).status,200);
assert.ok(g.fence>4);
assert.equal((await call(D2_S,{...P,action:'acquire',session:'other'})).status,409);
console.log('PASS: expired publication confirmation, mismatch refusal, exclusive new lease');
END
) | node --input-type=module
