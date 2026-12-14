import {resolveActiveVersionIdentity} from '../src/components/versions/activeVersionIdentity.js';
import {buildReadFailureContext} from '../src/components/state/projectReadFailureMeta.js';
import {joinDesignAutosave} from '../src/components/room/bass/optimiserPlan/completedPlanSave.js';
import fs from 'node:fs';import vm from 'node:vm';import test from 'node:test';import assert from 'node:assert/strict';
import {mergeProjectAndVersion,buildDesignState,buildSharedUpdate} from '../src/lib/versionAuthority.js';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const {parse}=require('@babel/parser');
const seats=n=>Array.from({length:n},(_,i)=>({id:'seat-'+i,x:1+i*.6,y:3.4,z:1.2,rowNumber:1}));
const fixture={project:{id:'audit-project',name:'Synthetic',active_version_id:'version-a',room_width:5.6,room_length:6.69,room_height:2.4},
 a:{id:'version-a',project_id:'audit-project',design_state:{dolby_config:'5.1',seating_positions:seats(3),selected_speakers:[],subwooferInstances:[]}},
 b:{id:'version-b',project_id:'audit-project',design_state:{dolby_config:'9.1.6',seating_positions:seats(5),selected_speakers:[{id:'FL',role:'FL',model:'q6-3'}],subwooferInstances:[]}}};
const source=fs.readFileSync('src/components/hooks/useProjectLoader.jsx','utf8');
const ast=parse(source,{sourceType:'module',plugins:['jsx']});
function extract(name){let found;function walk(x){if(!x||typeof x!=='object')return;if(x.type==='VariableDeclarator'&&x.id?.name===name){let n=x.init;if(n?.type==='CallExpression')n=n.arguments[0];found=source.slice(n.start,n.end);return;}for(const v of Object.values(x)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}walk(ast);if(!found)throw Error('Callback not found: '+name);return found;}
const clone=x=>JSON.parse(JSON.stringify(x)); const noop=()=>{};const ref=current=>({current});
function base(){let canonical={projectId:fixture.project.id,design:'loaded',status:'loaded',error:null,identity:{activeVersionId:fixture.a.id,saveBaseline:{project:clone(fixture.project),version:clone(fixture.a)}}};
 const app={activeVersionId:fixture.a.id,format:fixture.a.design_state.dolby_config,seats:clone(fixture.a.design_state.seating_positions),speakers:clone(fixture.a.design_state.selected_speakers),setProjectHydrationReady:noop,setSubwooferInstanceMigrationState:noop};app.setActiveVersionId=v=>app.activeVersionId=v;
 const c={isSharedProject:()=>false,isProtectedBaseline:()=>false,getSaveMode:()=>"direct",beginSaveMeasurement:()=>noop,loadAttemptRef:ref(0),buildReadFailureContext,joinDesignAutosave,
 console,Promise,JSON,Date,Number,String,Array,Map,Set,Error,setTimeout:()=>0,clearTimeout:noop,
 createSaveBaseline:(project,version)=>({project:clone(project),version:clone(version)}),
 saveBaselineRef:ref(canonical.identity.saveBaseline),DESIGN_CONFLICT:'DESIGN_SAVE_CONFLICT',assertSaveBaseline:noop,assertDesignUnchanged:async()=>{},
 activeProjectId:fixture.project.id,projectIdState:fixture.project.id,projectIdFromUrl:fixture.project.id,effectiveProjectId:fixture.project.id,
 appState:app,getProjectHydration:()=>canonical,hydrationAuthorityRef:ref({projectId:fixture.project.id,status:'loaded',loadGenerationId:1}),loadGenerationRef:ref(1),activeVersionIdRef:ref(fixture.a.id),commercialAuthorityRef:ref({}),loadedRoomDimensionsEditedRef:ref(false),hydratedStructuralCountsRef:ref({}),
 createAuthority:(p,g)=>({projectId:p,loadGenerationId:g}),markLoaded:x=>({...x,status:'loaded'}),markError:x=>({...x,status:'error'}),
 createCommercialAuthority:x=>x,setActiveCommercialAuthority:noop,clearCommercialEdits:noop,markCommercialHydrated:x=>x,normaliseCommercialSelections:()=>({}),setLoadState:x=>c.loadState=x,beginDesignHydration:noop,completeDesignHydration:(p,i)=>{canonical={...canonical,identity:{...canonical.identity,...i},design:'loaded'};},failDesignHydration:(p,e)=>{c.failed=e;},
 readProjectRecord:async()=>({...fixture.project,active_version_id:fixture.b.id}),readProjectVersionRecord:async id=>clone(id===fixture.b.id?fixture.b:fixture.a),invalidateProjectRead:noop,
 mergeProjectAndVersion,
 hydrateFromProject:p=>{c.hydrationCalls++;app.format=p.dolby_config;app.seats=clone(p.seating_positions);app.speakers=clone(p.selected_speakers);},hydrationCalls:0,setProjectNameState:noop,
 serializeProject:x=>x,manualSizeFromPersisted:()=>null,readPersistedScreenPlaneM:x=>x,resolveAbfuserQuantityFromProject:()=>({selectedQuantity:0,quantitySource:'none',legacyAutoQuantity:0}),buildSharedUpdate,buildDesignState,base44:{entities:{ProjectVersion:{update:async()=>{}}},functions:{invoke:async()=>({})}},window:{__APP_DEBUG:[]}};
 c.globalThis=c;return vm.createContext(c);
}
async function hydration({same=false,fresh=false,missing=false,foreign=false}={}){const c=base();if(same)c.readProjectRecord=async()=>clone(fixture.project);if(fresh)c.getProjectHydration=()=>({projectId:fixture.project.id,design:'pending',identity:null});if(missing)c.readProjectVersionRecord=async()=>null;if(foreign)c.readProjectVersionRecord=async()=>({...fixture.b,project_id:'other'});await vm.runInContext('('+extract('loadProject')+')',c)(null,fixture.project.id);return {loadedVersion:c.appState.activeVersionId,loadedRef:c.activeVersionIdRef.current,format:c.appState.format,seats:c.appState.seats.length,hydrationCalls:c.hydrationCalls,canonical:c.getProjectHydration().identity?.activeVersionId,error:c.failed||null};}
async function versionReadFailure(){const c=base();c.readProjectVersionRecord=async()=>{throw Error('AUDIT simulated version read rejected')};await vm.runInContext('('+extract('loadProject')+')',c)(null,fixture.project.id);return {format:c.appState.format,identity:c.appState.activeVersionId,loadStatus:c.loadState?.phase,error:c.failed||null};}
async function save(name,switchDuringAwait){const c=base();const payload={...clone(fixture.a.design_state),notes:'AUDIT delayed shared write'};let resume,entered;const sharedStarted=new Promise(r=>entered=r);const gate=new Promise(r=>resume=r);const rows={[fixture.a.id]:clone(fixture.a),[fixture.b.id]:clone(fixture.b)};const writes=[];
 Object.assign(c,{isHydratingRef:ref(false),hydrationCanSave:(a,p,g)=>a.status==='loaded'&&a.projectId===p&&a.loadGenerationId===g,setAutosaveStatus:x=>c.status=x,r:{dirty:true,inFlight:false,lastSavedSig:'old',lastSavedSharedSig:'old',lastQueuedSig:JSON.stringify(payload),saveToken:0},buildProjectData:()=>clone(payload),buildSharedProjectPayload:()=>clone(payload),computeSig:JSON.stringify,checkDestructiveSave:()=>({destructive:false}),guardCommercialSave:()=>({blocked:false}),COMMERCIAL_BLOCK_REASON:{},summariseCommercialSelections:()=>({}),logSaveEvent:noop,acknowledgeOptimiserPlanSave:noop,setProjectIdState:noop,runLatestSave:noop,AUTOSAVE_DEBOUNCE_MS:1000,MIGRATION_STATE:{PERSISTED:'persisted'},autosaveAttemptRef:ref(null)});
 c['__rdAutosaveRefs_'+fixture.project.id]=c.r;c.Project={update:async()=>{entered();await gate;return {id:fixture.project.id};}};c.base44.entities.ProjectVersion.update=async(id,body)=>{writes.push({id,body:clone(body)});rows[id]={...rows[id],...clone(body)};return rows[id];};
 // Conditional-write concurrency is tested with the actual helper separately;
 // these delayed adapters keep this suite focused on destination identity.
 c.saveSharedConditionally=async(b,p,guard)=>{const result=await c.Project.update(b.project.id,p);guard();return result;};
 c.saveDesignConditionally=async(b,ds,guard)=>{guard();return c.base44.entities.ProjectVersion.update(b.version.id,{design_state:ds});};
 c.performAutosave=vm.runInContext('('+extract('performAutosave')+')',c);
 const running=vm.runInContext('('+extract(name)+')',c)();await sharedStarted;
 if(switchDuringAwait){c.activeVersionIdRef.current=fixture.b.id;c.appState.activeVersionId=fixture.b.id;if(switchDuringAwait!=='version-only')c.loadGenerationRef.current++;c.hydrationAuthorityRef.current={...c.hydrationAuthorityRef.current,loadGenerationId:c.loadGenerationRef.current};}
 resume();const outcome=await running;return {callback:name,switched:switchDuringAwait,status:c.status,outcome,writes,versionBFormat:rows[fixture.b.id].design_state.dolby_config};}

test('same-project second read hydrates the actual newly requested version',async()=>{const r=await hydration();assert.equal(r.loadedVersion,fixture.b.id);assert.equal(r.canonical,fixture.b.id);assert.equal(r.format,'9.1.6');assert.equal(r.seats,5);assert.equal(r.hydrationCalls,1);});
test('same-version page mount preserves existing first-interaction edits',async()=>{const r=await hydration({same:true});assert.equal(r.loadedVersion,fixture.a.id);assert.equal(r.hydrationCalls,0);});
test('cold open applies the saved version rather than defaults',async()=>{const r=await hydration({fresh:true});assert.equal(r.format,'9.1.6');assert.equal(r.hydrationCalls,1);});
test('rejected version fetch remains a load error, not a successful default design',async()=>{const r=await versionReadFailure();assert.equal(r.loadStatus,'error');assert.match(r.error,/rejected/);assert.equal(r.identity,fixture.a.id);});
for(const mode of ['missing','foreign'])test(mode+' version cannot claim successful hydration',async()=>{const r=await hydration({[mode]:true});assert.match(r.error,/could not be loaded/);assert.equal(r.hydrationCalls,0);});
for(const name of ['trySaveNow','manualSaveProject'])for(const mode of [true,'version-only'])test(name+' refuses a switched version before dispatch ('+mode+')',async()=>{const r=await save(name,mode);assert.equal(r.writes.length,0);assert.equal(r.versionBFormat,'9.1.6');assert.equal(r.status,'error');});
for(const name of ['trySaveNow','manualSaveProject'])test(name+' normal save retains the captured A target',async()=>{const r=await save(name,false);assert.equal(r.writes.length,1);assert.equal(r.writes[0].id,fixture.a.id);assert.equal(r.versionBFormat,'9.1.6');assert.equal(r.status,'saved');});
test('version bar names the loaded design while the active pointer has advanced',()=>{const s=fs.readFileSync('src/components/versions/RoomDesignerVersionBar.jsx','utf8'),tree=parse(s,{sourceType:'module',plugins:['jsx']});let expression;function walk(x){if(!x||typeof x!=='object')return;if(x.type==='VariableDeclarator'&&x.id?.name==='displayedVersion')expression=s.slice(x.init.start,x.init.end);for(const v of Object.values(x)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}walk(tree);assert.ok(expression);const a={id:'a',version_name:'A'},b={id:'b',version_name:'B'};const r=vm.runInNewContext(expression,{identity:resolveActiveVersionIdentity({loadedVersionId:'a',versions:[a,b],activeVersion:b,activeVersionId:'b'})});assert.equal(r.id,'a');});

async function gateRead(reject=false,fast=false,mismatch=false){
 const s=fs.readFileSync('src/components/state/ProjectDesignHydrator.jsx','utf8'),tree=parse(s,{sourceType:'module',plugins:['jsx']});let fn;
 function walk(x){if(!x||typeof x!=='object')return;if(x.type==='CallExpression'&&x.callee?.name==='useEffect')fn=s.slice(x.arguments[0].start,x.arguments[0].end);for(const v of Object.values(x)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}walk(tree);
 const c=base();c.app=c.appState;c.projectId=fixture.project.id;c.app.roomDims={widthM:5.6,lengthM:6.69};c.app.isProjectHydrationReady=true;c.getActiveCommercialAuthority=()=>({});c.isCommercialHydrationComplete=()=>fast;
 let reads=0;c.readProjectRecord=async()=>{reads++;return {...fixture.project,active_version_id:fixture.b.id}};
 if(reject)c.readProjectVersionRecord=async()=>{throw Error('controlled version fetch rejected')};
 c.hydrateProjectIntoAppState=p=>c.hydrateFromProject(p);c.app.setProjectHydrationReady=v=>c.ready=v;
 if(!fast)c.getProjectHydration=()=>({projectId:fixture.project.id,design:'pending',identity:null});
 if(mismatch)c.app.activeVersionId=fixture.b.id;
 vm.runInContext('('+fn+')',c)();for(let i=0;i<12;i++)await Promise.resolve();return {reads,c};
}
test('opening gate refuses failed version reads rather than hydrating legacy defaults',async()=>{const {c}=await gateRead(true);assert.match(c.failed,/version fetch rejected/);assert.equal(c.hydrationCalls,0);assert.notEqual(c.ready,true);});
test('opening gate sets exact version identity with successful hydration',async()=>{const {c}=await gateRead();assert.equal(c.app.activeVersionId,fixture.b.id);assert.equal(c.app.format,'9.1.6');assert.equal(c.ready,true);});
test('opening gate retains same-version first-interaction state without rereading',async()=>{const {reads,c}=await gateRead(false,true);assert.equal(reads,0);assert.equal(c.hydrationCalls,0);});
test('opening gate does not retain an AppState with another version identity',async()=>{const {reads,c}=await gateRead(false,true,true);assert.equal(reads,1);assert.equal(c.hydrationCalls,1);assert.equal(c.app.activeVersionId,fixture.b.id);});
async function migration(created){const c=base();c.appState.activeVersionId=null;c.appState.seats.push({id:'new-seat',x:3,y:3.4,z:1.2});c.getProjectHydration=()=>({projectId:fixture.project.id,design:'loaded',identity:{activeVersionId:null}});let reads=0;c.readProjectRecord=async()=>({...fixture.project,active_version_id:++reads===1?null:fixture.a.id});c.base44.functions.invoke=async()=>({data:{migrated:created,version_id:fixture.a.id}});await vm.runInContext('('+extract('loadProject')+')',c)(null,fixture.project.id);return c;}
test('newly seeded V1 preserves a real first interaction made during migration',async()=>{const c=await migration(true);assert.equal(c.hydrationCalls,0);assert.equal(c.appState.seats.length,4);assert.equal(c.appState.activeVersionId,fixture.a.id);});
test('migration finding an existing V1 cannot relabel a stale working copy',async()=>{const c=await migration(false);assert.equal(c.hydrationCalls,1);assert.equal(c.appState.seats.length,3);assert.equal(c.appState.activeVersionId,fixture.a.id);});
