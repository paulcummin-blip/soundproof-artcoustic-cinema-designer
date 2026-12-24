import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import './_placement-loader.mjs';
const {computeP10RspNormalisedSpread: score}=await import('../src/components/utils/rp22/p10RspNormalisation.js');
const {cloneSavedDesignVersion}=await import('../src/components/versions/cloneSavedDesignVersion.js');

async function handler(name) {
  const out=await build({entryPoints:['base44/functions/'+name+'/entry.ts'],bundle:true,write:false,platform:'node',format:'esm',
    plugins:[{name:'disposable',setup(b){
      b.onResolve({filter:/^(npm:|base44:runtime)/},a=>({path:a.path,namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const secrets={}; export const createClientFromRequest=req=>req.client;'}));
    }}]});
  return (await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].contents).toString('base64'))).default;
}
const create=await handler('createProfessionalProject'), migrate=await handler('migrateProjectVersions');
function fixture(account=[],role='admin'){
  const user={id:'u',role,account_id:'qa',dealer_account_id:'dealer'};
  const db={User:[user],Account:account,Project:[],ProjectVersion:[],AccountUserAudit:[]};
  let i=0;
  const entities=Object.fromEntries(Object.entries(db).map(([key,rows])=>{
    const matches=q=>r=>Object.entries(q).every(([k,v])=>v===null?r[k]==null:r[k]===v);
    return [key,{
      async filter(q){return structuredClone(rows.filter(matches(q)))},
      async create(data){const row={...structuredClone(data),id:String(++i)};rows.push(row);return structuredClone(row)},
      async update(id,patch){return Object.assign(rows.find(r=>r.id===id),patch)},
      async updateMany(q,op){const found=rows.filter(matches(q));found.forEach(r=>Object.assign(r,op.$set));return {updated:found.length}}
    }];
  }));
  const client={auth:{me:async()=>user},entities,asServiceRole:{entities}};
  const invoke=(fn,data,env='dev')=>fn({client,headers:new Headers({'X-Data-Env':env}),json:async()=>data});
  return {db,client,invoke};
}
test('admin test data without an account row stays internal and scoped',async()=>{
  const {db,invoke}=fixture();
  const r=await invoke(create,{name:'QA',account_id:'foreign'});
  assert.equal(r.status,201,JSON.stringify(await r.json()));
  assert.equal(db.Project[0].account_id,'qa');assert.equal(db.Project[0].dealer_account_id,null);
  assert.equal(db.Project[0].commercial_tier,'INTERNAL');assert.equal(db.AccountUserAudit.length,0);
});
for(const [env,account,code] of [['prod',[],403],['dev',[{id:'qa',dealer_group:'RICHER_SOUNDS'}],423]]){
  test('preserve refusal '+code,async()=>{
    const {db,invoke}=fixture(account);assert.equal((await invoke(create,{},env)).status,code);assert.equal(db.Project.length,0);
  });
}
test('a dealer cannot claim test administrator access',async()=>{
  const {db,invoke}=fixture([],'user');assert.equal((await invoke(create,{role:'admin'})).status,403);assert.equal(db.Project.length,0);
});
test('concurrent first opens, ambiguous insert and duplicate protection',async()=>{
  for(const mode of ['normal','delayed','lost']){
    const {db,client,invoke}=fixture();db.Project.push({id:'p',account_id:'qa'});
    const table=client.entities.ProjectVersion, insert=table.create;
    table.create=async data=>{const row=await insert(data);if(mode==='lost')throw Error('response lost');
      if(mode==='delayed')await new Promise(r=>setTimeout(r,40));return row};
    const open=()=>invoke(migrate,{project_id:'p'});
    const replies=await Promise.all([open(),open(),open()]);
    const again=await open();assert.equal(again.status,200);assert.equal(db.ProjectVersion.length,1);
    const id=db.ProjectVersion[0].id;assert.equal(db.Project[0].active_version_id,id);
    assert.equal(replies.filter(r=>r.status===200).length,mode==='lost'?2:3);
    for(const r of replies)if(r.ok)assert.equal((await r.json()).version_id,id);
    assert.ok(!('initial_version_claim' in db.ProjectVersion[0].design_state));
  }
});
test('never select arbitrarily between two legacy originals',async()=>{
  const {db,invoke}=fixture();db.Project.push({id:'p'});
  for(const id of ['a','b'])db.ProjectVersion.push({id,project_id:'p',version_number:1});
  assert.equal((await invoke(migrate,{project_id:'p'})).status,500);
  assert.equal(db.ProjectVersion.length,2);assert.ok(!db.Project[0].active_version_id);
});
test('middle channels count once even with both spellings',()=>{
  const v={value:1}, a={TFL:v,TFR:v,TL:v,TR:v,TRL:v,TRR:v};
  assert.equal(score(a,{...a,TML:v,TMR:v}).rolesUsed.length,6);
  assert.equal(score({...a,TL:{value:10}},a).level,1);
});


import fs from 'node:fs';
const {openDesign}=await import('./fixtures/initialPlacementHarness.mjs');
const {serializeProject}=await import('@/components/utils/serializeProject');
const {mergeProjectAndVersion}=await import('../src/lib/versionAuthority.js');
for(const [i,x] of JSON.parse(fs.readFileSync(new URL('./fixtures/health22-cinemas.json',import.meta.url))).entries()){
 const room=x.fixtureRoom;
 test(room.name,async()=>{
 const {db,client,invoke}=fixture();
 const {room_length,room_width,room_height,name}=x.Project;
 const dims={room_length,room_width,room_height};
 const r=await invoke(create,{name,...(i===0?{}:i===1?dims:{room_length,room_width})});
 assert.equal(r.status,201);const p=db.Project[0];assert.equal(p.room_dimensions_pending,i!==1);
 if(i!==1)Object.assign(p,dims,{room_dimensions_pending:false});
 const open=()=>invoke(migrate,{project_id:p.id});
 const replies=await Promise.all([open(),open(),open()]);
 assert.equal(db.ProjectVersion.length,1);
 for(const rr of replies)assert.equal((await rr.json()).version_id,p.active_version_id);
 const d=openDesign(room); d.chooseSurrounds();d.chooseOverheads();
 const levels=d.levels(),saved=JSON.parse(JSON.stringify(serializeProject({placedSpeakers:d.speakers()}))).selected_speakers;
 d.close();
 const expected=structuredClone(x.observedGrades);
 for(const [seat,,,,,,grade] of x.p10Comparison?.arr||[])expected.seats[seat].p10=grade;


 const xyz=a=>a.map(s=>[s.role,s.model,s.position.x,s.position.y,s.position.z]);
 const old=x.ProjectVersion.design_state.selected_speakers;
 const orig=openDesign({...room,surroundModel:'evolve-2-1',overheadModel:'architect-2-1'},structuredClone(old));
 assert.deepEqual(xyz(orig.speakers()),xyz(old)); assert.deepEqual(orig.levels(),expected); orig.close();
 const moved=xyz(saved).filter((v,i)=>JSON.stringify(v)!==JSON.stringify(xyz(old)[i]));

 if(i<2){assert.deepEqual(levels,expected);assert.equal(moved.length,0)}
 else {assert.deepEqual(room.seats.map(s=>levels.seats[s.id].p10),[3,4,4,3,2,2,2,2]);
   const [f,m,r]=['TFL','TML','TRL'].map(role=>saved.find(s=>s.role===role).position.y);
   assert.ok(Math.min(m-f,r-m) >= (r-f)/3 && f<m && m<r);
   for (const [id, row] of Object.entries(expected.seats)) {
     for (const [parameter, grade] of Object.entries(row)) {
       if (grade >= 2) assert.ok(levels.seats[id][parameter] >= 2, id+' '+parameter+' fell below Level 2');
     }
   }
   assert.equal(levels.room.p11,4); assert.ok(moved.every(v=>v[0].startsWith('T')));}
 const v=db.ProjectVersion[0];v.design_state={...x.ProjectVersion.design_state,selected_speakers:saved};
 const original=JSON.stringify(v);
 const copy=()=>cloneSavedDesignVersion({client,projectId:p.id,sourceVersionId:v.id,slot:2,name:'Copy'});
 const v2=await copy();await assert.rejects(copy(),/occupied/);
 assert.equal(JSON.stringify(v),original);
 for(const ver of [v2,v]){
 p.active_version_id=ver.id;
 const [cold,rows]=JSON.parse(JSON.stringify([p,db.ProjectVersion]));
 const merged=mergeProjectAndVersion(cold,rows.find(a=>a.id===cold.active_version_id));
 assert.deepEqual(merged.subwooferInstances,v.design_state.subwooferInstances);
 assert.deepEqual(merged.seating_positions,v.design_state.seating_positions);
 const restored=openDesign({...room,surroundModel:'evolve-2-1',overheadModel:'architect-2-1'},merged.selected_speakers);
 assert.deepEqual(xyz(restored.speakers()),xyz(saved));assert.deepEqual(restored.levels(),levels);restored.close();
 }
 });
}

test('300 mm ceiling faces warn at a 149 mm edge and clear at 151 mm', async () => {
  const {getSpeakerModelMeta} = await import('@/components/models/speakers/registry');
  const {skylightClashingSpeakers} = await import('@/components/room/rv/utils/skylightGeometry');
  for (const model of ['architect-4-2-mk2', 'spitfire-cloud']) {
    const speaker = {role:'TML', model, position:{x:2,y:2,z:2.95}};
    for (const axis of ['x','y']) for (const offset of [0.149,0.151]) {
      const opening = {x:1.8,y:1.8,w:0.5,h:0.5,[axis]:2+offset};
      assert.equal(skylightClashingSpeakers([speaker],opening,{heightM:3.1,getModelDimsM:getSpeakerModelMeta}).length,offset<0.15?1:0);
    }
  }
});

// Placement consumes room geometry as read-only input, including nested points.
// Freeze each object so a temporary in-place move followed by a reset fails too.
function freezeGeometry(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeGeometry(child);
    Object.freeze(value);
  }
  return value;
}
const {door} = await import('./fixtures/initialPlacementRooms.mjs');
for (const {fixtureRoom} of JSON.parse(fs.readFileSync(new URL('./fixtures/health22-cinemas.json', import.meta.url)))) {
  for (const blocked of [false,true]) {
    test(fixtureRoom.name+' holds seats, RSP, room elements and installed speakers fixed · '+(blocked?'obstructed':'clear'),()=>{
      const {widthM:w,lengthM:l,heightM:h}=fixtureRoom.dims;
      const elements=blocked?[
        door('left',0,{length_m:l}),
        {id:'k', type:'skylight', surface:'ceiling', x_m:w/2, y_m:l/2, length_m:w, width_m:l},
        {id:'p', type:'projector', wall:'rear', x_lens_m:w/2, y_lens_m:l-0.8, z_lens_m:h-0.2,
          body_width_m:0.46, body_height_m:0.21, body_depth_m:0.517},
        {id:'c', type:'custom_wall', restriction:'on', thickness_m:0.1, p1:{x:0.2,y:l-1}, p2:{x:0.2,y:l}},
      ]:[];
      const room=freezeGeometry(structuredClone({...fixtureRoom,elements}));
      const before=structuredClone(room);
      const d=openDesign(room);
      const positions=()=>d.speakers().filter(s=>s.model && !/^(none|off)$/i.test(s.model)).map(s=>[s.role,structuredClone(s.position)]);
      const verify=(installed)=>{
        assert.deepEqual(room,before);
        assert.deepEqual(globalThis.__app.seatingPositions,before.seats);
        assert.deepEqual(globalThis.__app.roomElements,before.elements);
        assert.deepEqual(globalThis.__app.roomDims,before.dims);
        assert.deepEqual([globalThis.__app.mlpX_m,globalThis.__app.mlpY_m],[before.rsp.x,before.rsp.y]);
        for(const [role,position] of installed) assert.deepEqual(d.at(role),position,role);
      };
      try {
        const fronts=positions();
        d.chooseSurrounds(); verify(fronts);
        const bed=positions(); assert.ok(bed.length>fronts.length);
        d.chooseOverheads(); verify(bed);
        const installed=positions(); assert.ok(installed.length>bed.length);
        d.setRoom(freezeGeometry(structuredClone(before))); verify(installed);
        d.chooseOverheads(); verify(installed);
      } finally {d.close();}
    });
  }
}
