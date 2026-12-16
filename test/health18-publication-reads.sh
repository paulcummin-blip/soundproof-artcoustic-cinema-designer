#!/usr/bin/env bash
# Run from the root of the checkout under test. All SDK operations use fixture tables.
set -euo pipefail
(sed '/^\/\/ ── Switch off/,$d;s|\.\./base44|./base44|' test/share-step2-stored-editing.test.mjs; cat <<'BEND'
import {authoriseSharedEngineeringRead} from './base44/shared/sharedProjectAuthority.js';
import {readSharePilotConfiguration} from './base44/shared/pilotShareFlag.js';
db.SystemConfig=table([{share_pilot_enabled:true}]);
for(const name of ['Project','ProjectVersion']) db[name].rows.forEach(r=>r.controlled_save=true);
import {performSharedEngineeringOperation} from './base44/shared/sharedEngineeringPersistence.js';
{
const project = row('Project','pD2'), version = row('ProjectVersion','vD2');
project.notes='private';project.room_width=5;
Object.assign(version.design_state,{unrelated_field:'private',seating_positions:[{id:'s1',x:2,y:3,z:1}]});
const scope={project_id:project.id,version_id:version.id};
db.ProjectAnalysisCache=table([{...scope,account_id:D2,id:'c',current_fingerprint:'bass',completed_by_fingerprint:{bass:{ok:true}}}]);
grant().holder={actor:PAUL,session:'editor',fence:3,expiresAt:Date.now()+60000};
grant().fence=3;
let reads=0,writes=0,peak=0,live=0;
for(const t of Object.values(db)) for(const op of ['filter','create','updateMany']){
 const prev=t[op]; t[op]=async(...args)=>{op==='filter'?reads++:writes++;peak=Math.max(peak,++live);try{return await prev(...args)}finally{live--}};
}
async function probe(enabled=true,editing=true){
 await readSharePilotConfiguration(db);
 return performSharedEngineeringOperation(db,{
    session:PAUL_S,sharedEditingEnabled:editing,
    body:{...scope,entity:'ProjectAnalysisCache',op:'filter',editing_session:'editor',editing_fence:3,publication_probe:enabled}
 });
}
const initial=await probe(false);
const holder=await call(PAUL_S,{action:'holder',...P},{pilotConfiguration:await readSharePilotConfiguration(db)});
const geometry=await call(PAUL_S,{action:'read_shared',...scope},{pilotConfiguration:await readSharePilotConfiguration(db)});
assert.equal(holder.status,200);assert.equal(geometry.status,200);
const before={reads,writes};reads=writes=0;
const revised=await probe();
assert.equal(revised.status,200,JSON.stringify(revised.body));
const proof=revised.body.publication_check;
assert.equal(proof.version.updated_date,geometry.data.version.updated_date);
assert.equal(proof.project.room_width,geometry.data.project.room_width);
assert.deepEqual(proof.version.design_state.seating_positions,geometry.data.version.design_state.seating_positions);
assert.equal(proof.holder.fence,holder.data.holder.fence);
assert.equal(proof.holder.session,undefined);assert.ok(!JSON.stringify(proof).includes('private'));
assert.deepEqual(initial.body.records,revised.body.records);
assert.equal(writes,0);assert.ok(reads<before.reads);
console.log({before,after:{reads,writes}});
assert.equal((await probe(true,false)).status,409);
const g=grant();
for(const [obj,key,value] of [[g.holder,'expiresAt',0],[g.holder,'session','other'],[g.holder,'actor','other'],[g.holder,'fence',4],
 [g,'pending',{id:'pending'}],[g,'active',false],[project,'controlled_save',false],[version,'controlled_save',false],
 [db.ProjectAnalysisCache.rows[0],'account_id','different']]){
 const old=obj[key];obj[key]=value;
 const result=await probe(); assert.notEqual(result.status,200,key);assert.equal(result.body.publication_check,undefined);
 obj[key]=old;
}
console.log('PASS: scoped publication read, control, expiry, pending, account, revocation, privacy');
}
BEND
) | node --input-type=module
