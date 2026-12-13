
// Real React effects/timers with the production loader, serializer and screen hook.
// Only external entity I/O and the unused AppState context are replaced.
const assert=require('node:assert/strict');
const {createRequire}=require('node:module'), path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const root=process.cwd(), req=createRequire(root+'/package.json'), {build}=req('esbuild');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'screen-save-test-'));
let passed=0;function pass(name){passed++;console.log('PASS '+name);}
(async()=>{
await build({stdin:{contents:`export {useProjectLoader} from './src/components/hooks/useProjectLoader.jsx'; export {serializeProject} from './src/components/utils/serializeProject.jsx'; export {useScreenPlane} from './src/components/room/rv/hooks/useScreenPlane.jsx'; export {getModelDimsM} from './src/components/roomdesigner/utils/getModelDimsM.jsx'; export {safeCanon} from './src/components/room/utils/speakerHelpers.jsx';`,resolveDir:root,loader:'jsx'},bundle:true,platform:'node',format:'cjs',outfile:path.join(scratch,'production.cjs'),alias:{'@':root+'/src'},logLevel:'error',plugins:[{name:'isolated-io',setup(b){
b.onResolve({filter:/^react$/},()=>({path:req.resolve('react'),external:true}));
b.onResolve({filter:/entities\/Project$/},()=>({path:'project',namespace:'test-io'}));
b.onResolve({filter:/components\/AppStateProvider$/},()=>({path:'app',namespace:'test-io'}));
b.onLoad({filter:/.*/,namespace:'test-io'},a=>({contents:a.path==='project'?'export const Project={filter:(...a)=>globalThis.__screenTest.read(...a),update:(...a)=>globalThis.__screenTest.write(...a)};':'export const useAppState=()=>null;',loader:'js'}));
}}]});
const React=req('react'),{create,act}=req('react-test-renderer'),{useProjectLoader,serializeProject,useScreenPlane,getModelDimsM,safeCanon}=require(path.join(scratch,'production.cjs'));
const fixture={"id":"screen-plane-fixture","name":"Screen plane persistence","roomDims":"{\"widthM\":5.5,\"lengthM\":5.29,\"heightM\":2.4}","screen_size":87.8,"aspect_ratio":"16:9","manual_dimensions":false,"manual_width_m":0,"manual_height_m":0,"screen_front_plane_m":0.102,"screen_mount_mode":"baffle","float_depth_m":0.2,"tv_preset_key":"tv100","tv_width_mm":2230,"border_thickness_m":0.005,"rsp_mode":"manual_position","manual_rsp_x_m":0,"manual_rsp_y_m":3.81,"designated_rsp_seat_id":null,"seating_positions":[{"id":"seat-r1-c1","x":1.15,"y":3.81,"z":1.2,"rowNumber":1,"isPrimary":false,"isSecondary":false,"platformHeightM":0,"priority":"secondary"},{"id":"seat-r1-c2","x":1.95,"y":3.81,"z":1.2,"rowNumber":1,"isPrimary":false,"isSecondary":false,"platformHeightM":0,"priority":"secondary"},{"id":"seat-r1-c3","x":2.75,"y":3.81,"z":1.2,"rowNumber":1,"isPrimary":true,"isSecondary":false,"platformHeightM":0,"priority":"primary"},{"id":"seat-r1-c4","x":3.5500000000000003,"y":3.81,"z":1.2,"rowNumber":1,"isPrimary":false,"isSecondary":false,"platformHeightM":0,"priority":"secondary"},{"id":"seat-r1-c5","x":4.35,"y":3.81,"z":1.2,"rowNumber":1,"isPrimary":false,"isSecondary":false,"platformHeightM":0,"priority":"secondary"}],"selected_speakers":[{"id":"sl-1789134683748","role":"SL","label":"SL","model":"evolve-2-1_s","position":{"x":0.7670786704526473,"y":5.239,"z":1.25},"rotation":{"x":0,"y":0,"z":0},"draggable":true,"positionSource":"user","isOnRearWall":true},{"id":"sr-1789134683748","role":"SR","label":"SR","model":"evolve-2-1_s","position":{"x":4.732921329547352,"y":5.239,"z":1.25},"rotation":{"x":0,"y":0,"z":0},"draggable":true,"positionSource":"user","isOnRearWall":true},{"role":"FL","id":"FL-1","draggable":true,"model":"EVOLVE 4-2","position":{"x":0.8929346918323038,"y":0.051000000000000004,"z":1.17306475},"rotation":{"x":0,"y":0,"z":0},"positionSource":"user"},{"role":"FC","id":"FC-1","draggable":true,"model":"Multi (Mono)","position":{"x":2.75,"y":0.05,"z":0.5499999999999999},"rotation":{"x":0,"y":0,"z":0}},{"role":"FR","id":"FR-1","draggable":true,"model":"EVOLVE 4-2","position":{"x":4.607065308167696,"y":0.051000000000000004,"z":1.17306475},"rotation":{"x":0,"y":0,"z":0},"positionSource":"user"},{"id":"TFL","role":"TFL","label":"TFL","model":"architect-2-1","position":{"x":1.039919826290296,"y":2.6595122765992985,"z":2.25},"positionSource":"user"},{"id":"TFR","role":"TFR","label":"TFR","model":"architect-2-1","position":{"x":4.460080173709704,"y":2.6595122765992985,"z":2.25},"positionSource":"user"},{"id":"TRL","role":"TRL","label":"TRL","model":"architect-2-1","position":{"x":1.039919826290296,"y":4.960487723400702,"z":2.25},"positionSource":"user"},{"id":"TRR","role":"TRR","label":"TRR","model":"architect-2-1","position":{"x":4.460080173709704,"y":4.960487723400702,"z":2.25},"positionSource":"user"}],"selected_speakers_by_role":{},"spl_speaker_nodes":[],"front_subs_cfg":{"model":"sub2-12","count":2,"positions":[{"x":1.375,"y":0.1375},{"x":4.125,"y":0.1375}],"tuning":[],"orientation":"vertical","bottomHeightM":0.05},"rear_subs_cfg":{"model":"sub2-12","count":2,"positions":[{"x":1.375,"y":5.1525},{"x":4.125,"y":5.1525}],"tuning":[],"orientation":"vertical","bottomHeightM":0.05},"subwooferInstances":[{"id":"sub-front-1","model":"sub2-12","enabled":true,"position":{"x":1.375,"y":0.1375},"bottomHeightM":0.05,"rotationDeg":0,"positionSource":"user","legacyGroup":"front","symmetryLinkId":null,"gainDb":0,"delayMs":0,"polarity":1,"tuningSource":"v2-optimised","appliedV2Provenance":{"stageKey":"delay","candidateId":"grouped-delay:[\"sub-rear-1\",\"sub-rear-2\"]:20","baselineFingerprint":"cal:v7:d22f48a751d9210d|rot:0,0,0,0|apply:{\"timing\":\"stage2-canonical-v6-delay-lag\",\"provenance\":[[\"sub-front-1\",\"manual\"],[\"sub-front-2\",\"manual\"],[\"sub-rear-1\",\"manual\"],[\"sub-rear-2\",\"manual\"]],\"priorities\":[[\"seat-r1-c1\",false,\"secondary\"],[\"seat-r1-c2\",false,\"secondary\"],[\"seat-r1-c3\",true,\"primary\"],[\"seat-r1-c4\",false,\"secondary\"],[\"seat-r1-c5\",false,\"secondary\"]],\"amplifierPowerPerSubW\":0,\"p18TargetBasis\":\"minimum\"}","appliedFingerprint":"cal:v7:d22f48a751d9210d|rot:0,0,0,0|apply:{\"timing\":\"stage2-canonical-v6-delay-lag\",\"provenance\":[[\"sub-front-1\",\"manual\"],[\"sub-front-2\",\"manual\"],[\"sub-rear-1\",\"manual\"],[\"sub-rear-2\",\"manual\"]],\"priorities\":[[\"seat-r1-c1\",false,\"secondary\"],[\"seat-r1-c2\",false,\"secondary\"],[\"seat-r1-c3\",true,\"primary\"],[\"seat-r1-c4\",false,\"secondary\"],[\"seat-r1-c5\",false,\"secondary\"]],\"amplifierPowerPerSubW\":0,\"p18TargetBasis\":\"minimum\"}"}},{"id":"sub-front-2","model":"sub2-12","enabled":true,"position":{"x":4.125,"y":0.1375},"bottomHeightM":0.05,"rotationDeg":0,"positionSource":"user","legacyGroup":"front","symmetryLinkId":null,"gainDb":0,"delayMs":0,"polarity":1,"tuningSource":"v2-optimised","appliedV2Provenance":{"stageKey":"delay","candidateId":"grouped-delay:[\"sub-rear-1\",\"sub-rear-2\"]:20","baselineFingerprint":"cal:v7:d22f48a751d9210d|rot:0,0,0,0|apply:{\"timing\":\"stage2-canonical-v6-delay-lag\",\"provenance\":[[\"sub-front-1\",\"manual\"],[\"sub-front-2\",\"manual\"],[\"sub-rear-1\",\"manual\"],[\"sub-rear-2\",\"manual\"]],\"priorities\":[[\"seat-r1-c1\",false,\"secondary\"],[\"seat-r1-c2\",false,\"secondary\"],[\"seat-r1-c3\",true,\"primary\"],[\"seat-r1-c4\",false,\"secondary\"],[\"seat-r1-c5\",false,\"secondary\"]],\"amplifierPowerPerSubW\":0,\"p18TargetBasis\":\"minimum\"}","appliedFingerprint":"cal:v7:d22f48a751d9210d|rot:0,0,0,0|apply:{\"timing\":\"stage2-canonical-v6-delay-lag\",\"provenance\":[[\"sub-front-1\",\"manual\"],[\"sub-front-2\",\"manual\"],[\"sub-rear-1\",\"manual\"],[\"sub-rear-2\",\"manual\"]],\"priorities\":[[\"seat-r1-c1\",false,\"secondary\"],[\"seat-r1-c2\",false,\"secondary\"],[\"seat-r1-c3\",true,\"primary\"],[\"seat-r1-c4\",false,\"secondary\"],[\"seat-r1-c5\",false,\"secondary\"]],\"amplifierPowerPerSubW\":0,\"p18TargetBasis\":\"minimum\"}"}},{"id":"sub-rear-1","model":"sub2-12","enabled":true,"position":{"x":1.375,"y":5.1525},"bottomHeightM":0.05,"rotationDeg":0,"positionSource":"user","legacyGroup":"rear","symmetryLinkId":null,"gainDb":0,"delayMs":23.218584995627893,"polarity":1,"tuningSource":"v2-optimised","appliedV2Provenance":{"stageKey":"delay","candidateId":"grouped-delay:[\"sub-rear-1\",\"sub-rear-2\"]:20","baselineFingerprint":"cal:v7:d22f48a751d9210d|rot:0,0,0,0|apply:{\"timing\":\"stage2-canonical-v6-delay-lag\",\"provenance\":[[\"sub-front-1\",\"manual\"],[\"sub-front-2\",\"manual\"],[\"sub-rear-1\",\"manual\"],[\"sub-rear-2\",\"manual\"]],\"priorities\":[[\"seat-r1-c1\",false,\"secondary\"],[\"seat-r1-c2\",false,\"secondary\"],[\"seat-r1-c3\",true,\"primary\"],[\"seat-r1-c4\",false,\"secondary\"],[\"seat-r1-c5\",false,\"secondary\"]],\"amplifierPowerPerSubW\":0,\"p18TargetBasis\":\"minimum\"}","appliedFingerprint":"cal:v7:d22f48a751d9210d|rot:0,0,0,0|apply:{\"timing\":\"stage2-canonical-v6-delay-lag\",\"provenance\":[[\"sub-front-1\",\"manual\"],[\"sub-front-2\",\"manual\"],[\"sub-rear-1\",\"manual\"],[\"sub-rear-2\",\"manual\"]],\"priorities\":[[\"seat-r1-c1\",false,\"secondary\"],[\"seat-r1-c2\",false,\"secondary\"],[\"seat-r1-c3\",true,\"primary\"],[\"seat-r1-c4\",false,\"secondary\"],[\"seat-r1-c5\",false,\"secondary\"]],\"amplifierPowerPerSubW\":0,\"p18TargetBasis\":\"minimum\"}"}},{"id":"sub-rear-2","model":"sub2-12","enabled":true,"position":{"x":4.125,"y":5.1525},"bottomHeightM":0.05,"rotationDeg":0,"positionSource":"user","legacyGroup":"rear","symmetryLinkId":null,"gainDb":0,"delayMs":23.218584995627893,"polarity":1,"tuningSource":"v2-optimised","appliedV2Provenance":{"stageKey":"delay","candidateId":"grouped-delay:[\"sub-rear-1\",\"sub-rear-2\"]:20","baselineFingerprint":"cal:v7:d22f48a751d9210d|rot:0,0,0,0|apply:{\"timing\":\"stage2-canonical-v6-delay-lag\",\"provenance\":[[\"sub-front-1\",\"manual\"],[\"sub-front-2\",\"manual\"],[\"sub-rear-1\",\"manual\"],[\"sub-rear-2\",\"manual\"]],\"priorities\":[[\"seat-r1-c1\",false,\"secondary\"],[\"seat-r1-c2\",false,\"secondary\"],[\"seat-r1-c3\",true,\"primary\"],[\"seat-r1-c4\",false,\"secondary\"],[\"seat-r1-c5\",false,\"secondary\"]],\"amplifierPowerPerSubW\":0,\"p18TargetBasis\":\"minimum\"}","appliedFingerprint":"cal:v7:d22f48a751d9210d|rot:0,0,0,0|apply:{\"timing\":\"stage2-canonical-v6-delay-lag\",\"provenance\":[[\"sub-front-1\",\"manual\"],[\"sub-front-2\",\"manual\"],[\"sub-rear-1\",\"manual\"],[\"sub-rear-2\",\"manual\"]],\"priorities\":[[\"seat-r1-c1\",false,\"secondary\"],[\"seat-r1-c2\",false,\"secondary\"],[\"seat-r1-c3\",true,\"primary\"],[\"seat-r1-c4\",false,\"secondary\"],[\"seat-r1-c5\",false,\"secondary\"]],\"amplifierPowerPerSubW\":0,\"p18TargetBasis\":\"minimum\"}"}}],"dolby_config":"5.1.4","lcr_aim_mode":"flat","room_elements":[],"spl_config":{"lcrW":100,"surroundsW":100,"overheadsW":100,"globalPowerW":100,"globalEqHeadroomDb":0,"radiationMode":"half-space","p13Mode":"minimum","perRole":{},"selectedP14Level":2,"lcrHeightM":0.5499999999999999,"lcrHeightManual":false,"lcrLRHeightM":1.17306475,"p14Mode":"minimum","selectedP14TargetBasis":"minimum","p12_mode":"minimum","p12_level":2,"lcrLRHeightManual":true}};
const writes=[],timers=new Map();let timerId=0,now=0,phase='initial';
global.setInterval=(fn,ms)=>{let id=++timerId;timers.set(id,{fn,ms,kind:'interval',at:now});return id;};
global.clearInterval=id=>timers.delete(id);
global.setTimeout=(fn,ms)=>{let id=++timerId;timers.set(id,{fn,ms,kind:'timeout',at:now});return id;};
global.clearTimeout=id=>timers.delete(id);
global.window={location:{search:'?projectId='+fixture.id},localStorage:{getItem:()=>null,setItem:()=>{}},dispatchEvent:()=>{},__APP_DEBUG:[]};
global.CustomEvent=class{};
global.__screenTest={read:async()=>[fixture],write:async(id,data)=>{writes.push({phase,plane:data.screen_front_plane_m,live:latest.screenFrontPlaneM});return {id,...data};}};
const initial={roomDims:JSON.parse(fixture.roomDims),screen:{},screenFrontPlaneM:0,seatingPositions:[],roomElements:[],speakerSystem:{placedSpeakers:[]},subwooferInstances:[],subwooferInstancesStatus:'VALID',subwooferInstanceMigrationState:'NONE',isHydrated:true};
let latest,change,returned;
function Host(){
 const [state,setState]=React.useState(initial);change=patch=>setState(s=>({...s,...patch}));
 const setters=React.useMemo(()=>Object.fromEntries(['Screen','RoomDims','SeatingPositions','RoomElements','SpeakerSystem','SubwooferInstances','SubwooferInstancesStatus','SubwooferInstanceMigrationState','Subwoofers','FrontSubsCfg','RearSubsCfg','SelectedSpeakersByRole','SpeakerNodes','ScreenFrontPlaneM','RspMode','ManualRspY_m','ManualRspX_m','DesignatedRspSeatId','SeatingRows','SeatsPerRow','MlpBasis','RowSpacingM','SeatsPerRowByRow','DolbyPreset','RowEarHeights','SplConfig','MlpY_m','ProjectHydrationReady'].map(n=>['set'+n,v=>setState(s=>{const k=n[0].toLowerCase()+n.slice(1);return {...s,[k]:typeof v==='function'?v(s[k]):v};})])),[]);
 latest={...state,...setters};
 returned=useProjectLoader(latest,{...setters,projectIdFromUrl:fixture.id,screen:state.screen,stableDimensions:state.roomDims,dimensions:state.roomDims,seatingPositions:state.seatingPositions,roomElements:state.roomElements,placedSpeakers:state.speakerSystem.placedSpeakers,dolbyPreset:fixture.dolby_config});
 return null;
}
let renderer;await act(async()=>{renderer=create(React.createElement(Host));});

assert.equal(latest.screenFrontPlaneM,.102);pass('saved .102 hydrates unchanged');
async function run(kind){for(const [id,t]of [...timers])if(t.kind===kind){if(kind==='timeout')timers.delete(id);await act(async()=>{await t.fn();});}}
phase='transient-zero-before-live-geometry';await act(async()=>change({screenFrontPlaneM:0}));
const zeroTimeout=[...timers.values()].find(t=>t.kind==='timeout');
phase='canonical-geometry-ready';await act(async()=>change({screenFrontPlaneM:.102}));
phase='old-interval-with-current-state';await run('interval');
assert.equal(writes.at(-1).plane,.102);assert.equal(writes.at(-1).live,.102);pass('recurring autosave reads current .102, not captured zero');
if(zeroTimeout)await act(async()=>zeroTimeout.fn());
assert.ok(writes.every(w=>w.plane===.102));pass('an obsolete debounce cannot restore zero');
phase='intentional-plane-edit';await act(async()=>change({screenFrontPlaneM:.222}));
await act(async()=>returned.handleSaveProject());
assert.equal(writes.at(-1).plane,.222);pass('manual save retains the current explicit edit');
phase='explicit-zero';await act(async()=>change({screenFrontPlaneM:0}));
await act(async()=>returned.handleSaveProject());
assert.equal(writes.at(-1).plane,0);pass('an explicit zero remains a distinct valid persistence value');
const pendingCallbacks=[...timers.values()].map(t=>t.fn);
await act(async()=>renderer.unmount());
const count=writes.length;for(const fn of pendingCallbacks)await act(async()=>fn());
assert.equal(writes.length,count);pass('queued callbacks cannot write after unmount');
for(const v of [undefined,null,'', '  ',NaN,Infinity,-1,false,{}]){
 const payload=serializeProject({screenFrontPlaneM:v});
 assert.ok(!Object.hasOwn(payload,'screen_front_plane_m'));
 assert.equal({...{screen_front_plane_m:.102},...payload}.screen_front_plane_m,.102);
}
for(const v of [0,.102,'0','0.102'])assert.equal(serializeProject({screenFrontPlaneM:v}).screen_front_plane_m,Number(v));
pass('missing/invalid values preserve the existing entity; explicit numeric values round-trip');
let reportWrites=[],result,reportReadOnly=true,reportSpeakers=fixture.selected_speakers,reportFrames=[];
function ReportProbe(){result=useScreenPlane({placedSpeakers:reportSpeakers,frontSubs:[],screen:{visibleWidthInches:87.8,floatDepthM:.2},getModelDimsM,getCanonicalRole:safeCanon,aimAtMLP:false,lcrAngleInfo:{L:0,R:0},mlpDotY_m:3.81,appState:{roomDims:initial.roomDims,lcrAimMode:'flat',screenFrontPlaneM:.102,setScreenFrontPlaneM:v=>reportWrites.push(v)},onScreenPlaneChange:v=>reportWrites.push(v),onScreenPlaneYChange:v=>reportWrites.push(v),readOnly:reportReadOnly});reportFrames.push(result.screenPlaneY);return null;}
await act(async()=>{renderer=create(React.createElement(ReportProbe));});

await run('timeout');
assert.deepEqual(reportWrites,[]);assert.ok(reportFrames.every(v=>v===.102));pass('report mount uses .102 on every frame and makes no plane writeback');
await act(async()=>renderer.unmount());
reportSpeakers=[];reportFrames=[];
await act(async()=>{renderer=create(React.createElement(ReportProbe));});
await run('timeout');
assert.deepEqual(reportWrites,[]);assert.ok(reportFrames.every(v=>v===.102));pass('incomplete report speaker inputs cannot replace canonical plane with zero');
await act(async()=>renderer.unmount());
reportReadOnly=false;reportSpeakers=fixture.selected_speakers;reportFrames=[];
await act(async()=>{renderer=create(React.createElement(ReportProbe));});
assert.equal(result.screenPlaneY,.102);assert.ok(reportWrites.includes(.102));pass('normal Room Designer geometry still resolves and publishes .102');
// A correct final plane alone misses a placeholder published during a view remount.
await act(async()=>renderer.unmount());
for (const view of ['Plan', 'Split']) {
  reportFrames=[]; reportWrites=[];
  await act(async()=>{renderer=create(React.createElement(ReportProbe));});
  assert.ok(reportFrames.length && reportFrames.every(v => v === .102), JSON.stringify({view, reportFrames}));
  assert.ok(reportWrites.length && reportWrites.every(v => v === .102), JSON.stringify({view, reportWrites}));
  pass(view + ' renders and publishes only the calculated plane');
  await act(async()=>renderer.unmount());
}
fs.rmSync(scratch,{recursive:true,force:true});
console.log(JSON.stringify({passed,failed:0}));

})().catch(e=>{console.error(e);process.exitCode=1;});