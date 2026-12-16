#!/usr/bin/env bash
# Run from the root of the checkout under test. All SDK operations use fixture tables.
set -euo pipefail
(sed '/^\/\/ ── Switch off/,$d;s|\.\./base44|./base44|' test/share-step2-stored-editing.test.mjs; cat <<'BEND'
import {authoriseSharedEngineeringRead} from './base44/shared/sharedProjectAuthority.js';
import {readSharePilotConfiguration} from './base44/shared/pilotShareFlag.js';
db.SystemConfig=table([{share_pilot_enabled:true}]);
for(const name of ['Project','ProjectVersion']) db[name].rows.forEach(r=>r.controlled_save=true);
let reads=0,writes=0,peak=0,live=0;
for(const t of Object.values(db)) for(const op of ['filter','create','updateMany']){
 const prev=t[op]; t[op]=async(...args)=>{op==='filter'?reads++:writes++;peak=Math.max(peak,++live);try{return await prev(...args)}finally{live--}};
}
async function measure(useList){
 reads=writes=0;
 const listed=await call(PAUL_S,{action:'list'},{pilotConfiguration:await readSharePilotConfiguration(db)});
 assert.equal(listed.status,200);
 const available=listed.data.available_cards||[];
 assert.ok(available.includes('pD2'));
 let holders=0;
 for(const {id} of listed.data.projects){
   if(useList&&available.includes(id))continue;
   holders++;
   const h=await call(PAUL_S,{action:'holder',project_id:id},{pilotConfiguration:await readSharePilotConfiguration(db)});
   if(available.includes(id)) {assert.equal(h.data.holder_role,null);assert.equal(h.data.editing_enabled,true);}
 }
 return {cards:listed.data.projects.length,holders,reads,writes};
}
const before=await measure(false),after=await measure(true);
console.log({before,after});
assert.ok(after.reads<before.reads);assert.equal(after.writes,0);
const available=async(extra)=>((await call(PAUL_S,{action:'list'},extra)).data.available_cards||[]).includes('pD2');
assert.equal(await available({sharedEditingEnabled:false}),false);
for(const [obj,key,value] of [[grant(),'pending',{id:'pending'}],[grant(),'holder',{actor:PAUL,expiresAt:Date.now()+60000}],
 [grant(),'closing_holder',{expiresAt:Date.now()+60000}],[grant(),'active',false],[row('ProjectVersion','vD2'),'controlled_save',false]]){
 const prev=obj[key];obj[key]=value;assert.equal(await available(),false,key);obj[key]=prev;
}
console.log('PASS: verified free cards only, live, interrupted, closing and unverified cards withheld');
BEND
) | node --input-type=module
