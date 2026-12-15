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
for(const who of [D2_S,PAUL_S]){
 const session=who.id;
 for(const action of [...(who===D2_S?['designer_status']:['list','open']),'holder','acquire','renew','save','evidence','release']){
   reads=writes=peak=0;
   const pilotConfiguration=await readSharePilotConfiguration(db);
   const input={action,...P};
   if(action==='list')delete input.project_id;
   if(['acquire','renew','save','release'].includes(action))input.session=session;
   if(['renew','save','release'].includes(action))input.fence=grant().fence;
   if(action==='save')Object.assign(input,{save_id:'change-'+who.id,changes:{design_state:{screen_size:who===D2_S?131:132}},revision:row('ProjectVersion','vD2').updated_date});
   const result=action==='evidence'?{status:(await authoriseSharedEngineeringRead(db,who,'pD2','vD2'))?200:403}:await call(who,input,{pilotConfiguration});
   assert.equal(result.status,200);
   console.log(who===D2_S?'owner':'recipient',action,result.status,reads,writes,peak);
 }
}
BEND
) | node --input-type=module
