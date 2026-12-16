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
const g=grant(),update=db.ProjectSharePilotGrant.updateMany;
for(const [user,who] of [[D2_S,'owner'],[PAUL_S,'recipient']]){
 for(const [outcome,expected] of [['own-save',200],['pending',503],['second-race',503],['no-progress',403],
    ['new-holder',403],['other-session',403],['new-fence',403],['expired',403],['revoked',403],['regranted',403]]){
   const holder={actor:user.id,session:'s',fence:20,expiresAt:Date.now()+30000};
   Object.assign(g,{generation:4,active:true,revision:30,fence:20,holder,pending:null});
   let mutations=0;
   db.ProjectSharePilotGrant.updateMany=async(q,u)=>{
     mutations++;
     if(mutations>1 && outcome!=='second-race')return update(q,u);
     if(outcome!=='no-progress')g.revision+=2;
     if(outcome==='pending')g.pending={id:'in-progress'};
     if(outcome==='new-holder')g.holder={...holder,actor:'another'};
     if(outcome==='other-session')g.holder={...holder,session:'different'};
     if(outcome==='new-fence'){g.fence++;g.holder={...holder,fence:g.fence};}
     if(outcome==='expired')g.holder={...holder,expiresAt:1};
     if(outcome==='revoked')g.active=false;
     if(outcome==='regranted')g.generation++;
     return {updated:0};
   };
   const r=await call(user,{...P,action:'renew',session:'s',fence:20});
   assert.equal(r.status,expected,who+' '+outcome+' '+JSON.stringify(r.data));
   if(expected===200){
     assert.equal(r.data.renewed,true);assert.equal(g.revision,33);
     assert.equal(r.data.fence,20);assert.equal(r.data.session,'s');assert.equal(mutations,2);
   } else {
     assert.ok(!r.data.renewed);assert.equal(mutations,outcome==='second-race'?2:1);
     if(outcome==='pending')assert.equal(g.pending.id,'in-progress');
   }
 }
}
console.log('PASS: owner and recipient, 20 renewal races including live, expired, different and revoked leases');
END
) | node --input-type=module
