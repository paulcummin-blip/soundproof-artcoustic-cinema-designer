import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act, create} from 'react-test-renderer';
import {transformSync} from 'esbuild';
import {readFileSync} from 'node:fs';
import * as geometry from '../src/components/engineering/savedGeometryAuthority.js';
import * as seating from '../src/components/room/seating/defaultSeatingAuthority.js';
import * as priority from '../src/components/utils/seatPriorityAuthority.js';

// Execute the shipped hooks. Only stores and unrelated read services are isolated.
function moduleAt(path, services={}) {
  const code=transformSync(readFileSync('src/components/'+path,'utf8'),{
    format:'cjs',loader:'jsx',define:{'import.meta.env.DEV':'false'},
  }).code;
  const mod={exports:{}};
  new Function('require','module',code)(id=>id==='react'?React:services, mod);
  return mod.exports;
}
const y=3.2843756179069703;
const seats=[3,4].flatMap((count,r)=>Array.from({length:count},(_,i)=>({
  id:'seat-r'+(r+1)+'-c'+(i+1),x:2.25+(i-(count-1)/2)*.6,y:y+1.8*r,z:r?1.6:1.2,
  positionSource:'auto',rowNumber:r+1,priority:Math.abs(i-(count-1)/2)<=.5?'primary':'secondary'
})));
const room={id:'p',room_width:4.5,room_length:6,room_height:2.5};
const version=(id,list=seats)=>({project_id:'p',id,design_state:{mlp_basis:'middle',seating_positions:list,screen_front_plane_m:.275,screen_size:130}});
const snapshot=(id,list=seats)=>({seatingPositions:list,report_project:{...room,...version(id,list).design_state,project_id:'p',version_id:id}});
const element=(fn,props)=>React.createElement(fn,props);
test('delayed local loader preserves the saved front row. Only an explicit middle edit shifts both rows and invalidates old evidence',async()=>{
 const {useSeatingRebuild}=moduleAt('hooks/useSeatingRebuild.jsx',{
   ...seating,...priority,...moduleAt('room/seatingUtils.jsx'),isSharedReadOnly:()=>false,useEditingControlState:()=>({status:'none'})
 });
 let edits=0,root;
 const appState={activeVersionId:'v',isHydrated:true,isProjectHydrationReady:true,
   seatingPositions:seats,mlpY_m:y,screenFrontPlaneM:.275,screen:{visibleWidthInches:130},
   roomDims:{widthM:4.5,lengthM:6},rowCentersM:[y,y+1.8],setRowCentersM(rows){appState.rowCentersM=rows},
   setSeatingPositions(fn){edits++;appState.seatingPositions=fn(appState.seatingPositions)}};
 const props={appState,resolvedProjectId:'p',seatingLoadedEpochRef:{current:0},didUserRequestResetRef:{current:false},
   _seatsPerRowByRow:[3,4],_seatingRows:2,_rowSpacingM:1.8,_seatSpacing:.6,_mlpBasis:'middle',
   stableDimensions:{width:4.5,length:6},_rowEarHeights:[1.2,1.6]};
 function Render(p){useSeatingRebuild(p);return null}
 async function step(phase,basis='middle',epoch=0) {
   const el=element(Render,{...props,loadState:{phase},seatingArrangementBasis:basis,seatingConfigEpoch:epoch});
   await act(async()=>{if(root)root.update(el);else root=create(el)});
 }
 await step('idle'); await step('loading'); await step('loaded','front');
 assert.equal(edits,0); assert.deepEqual(appState.seatingPositions,seats);
 await step('loaded','middle',1);
 assert.equal(edits,1);
 const edited=appState.seatingPositions;
 edited.forEach((s,i)=>{assert.ok(Math.abs(s.y-seats[i].y+.9)<1e-8);assert.equal(s.priority,seats[i].priority)});
 assert.equal(appState.mlpY_m,y);
 const accepts=(saved,calc)=>geometry.matchesSavedGeometry('p','v',version('v',saved),snapshot('v',calc),room);
 assert.equal(accepts(seats,edited),false);assert.equal(accepts(edited,seats),false);assert.equal(accepts(edited,edited),true);
 root.unmount();
});
test('a version transition never exposes old authority while the next geometry read is pending or mismatched',async()=>{
 let finish,root,last; const seen=[];
 const shifted=seats.map(s=>({...s,y:s.y-.9}));
 const noop=()=>undefined;
 const {useVersionedEngineeringAuthority:useAuthority}=moduleAt('engineering/useVersionedEngineeringAuthority.js',{
   ...geometry,subscribeDurablePublication:noop,readLocalHandoff:noop,subscribeDesignReviewHandoff:noop,
   fetchDurablePublication:async(p,id)=>({status:'current',publication:{report_snapshot:snapshot(id,id==='bad'?shifted:seats)}}),
   readProjectRecord:async()=>room,readProjectVersionRecord:id=>id==='bad'?new Promise(r=>{finish=r}):version(id),
   useCompletedBassAuthority:()=>({hydrationSettled:true}),useSharedBassAuthorityReconciliation:noop,useBassReconciliationStatus:noop,
   buildDurableSnapshot:({publication})=>publication,composeAuthoritySnapshot:({durableSnapshot})=>durableSnapshot,
   extractEngineeringSummary:s=>s,resolvePublishedBassFreshness:()=>({matches:true}),applyRestoredBassAuthority:s=>s,
   classifyAuthorityState:noop,isAuthorityAvailable:noop,assessEngineeringReportCompleteness:s=>({complete:!!s}),
   auditFinalReportAuthority:()=>({allowed:true}),usePublicationAttempt:noop,
   auditDurablePublication:({durable,authorityComplete})=>({allowed:!!durable?.publication&&authorityComplete})
 });
 function Check({id}){last=useAuthority('p',id,{finalReport:true});seen.push([id,last.durablyPublished,last.reportComplete,!!last.publication]);return null}
 await act(async()=>{root=create(element(Check,{id:'good'}))});
 assert.ok(last.reportComplete);
 await act(async()=>{root.update(element(Check,{id:'bad'}))});
 assert.ok(last.loading);assert.ok(finish);
 await act(async()=>{finish(version('bad'))});
 assert.equal(last.durable.status,'stale');
 assert.deepEqual(seen.filter(([id,...values])=>id==='bad'&&values.some(Boolean)),[]);
 await act(async()=>{root.update(element(Check,{id:'restored'}))});
 assert.equal(last.reportComplete,true);root.unmount();
});
test('matching rows alone cannot admit frozen facts from a different selection',()=>{
 for(const patch of [{project_id:'other'},{version_id:'other'}]){
   const report=snapshot('v');
   Object.assign(report.report_project,patch);
   assert.equal(geometry.matchesSavedGeometry('p','v',version('v'),report,room),false);
 }
});

test('a pinned report is viewable but cannot enable a fresh issue against displaced seats, an unreadable room or a delayed selection',async()=>{
 let finish,root,last;const noop=()=>undefined;
 const {useVersionedEngineeringAuthority:useAuthority}=moduleAt('engineering/useVersionedEngineeringAuthority.js',{
   ...geometry,subscribeDurablePublication:noop,readLocalHandoff:noop,subscribeDesignReviewHandoff:noop,
   fetchDurablePublication:async(p,id)=>({status:'current',publication:{engineering_fingerprint:'same',report_snapshot:snapshot(id)}}),
   readProjectRecord:async()=>room,readProjectVersionRecord:id=>id==='missing'?Promise.reject(Error('unavailable')):new Promise(r=>{finish=r}),
   useCompletedBassAuthority:()=>({hydrationSettled:true}),useSharedBassAuthorityReconciliation:noop,useBassReconciliationStatus:noop,
   buildDurableSnapshot:({publication})=>publication,composeAuthoritySnapshot:({durableSnapshot})=>durableSnapshot,
   extractEngineeringSummary:s=>s,resolvePublishedBassFreshness:()=>({matches:true}),applyRestoredBassAuthority:s=>s,
   classifyAuthorityState:noop,isAuthorityAvailable:noop,assessEngineeringReportCompleteness:s=>({complete:!!s}),
   auditFinalReportAuthority:()=>({allowed:true}),usePublicationAttempt:noop,
   auditDurablePublication:({durable,authorityComplete})=>({allowed:!!durable?.publication&&authorityComplete})
 });
 function Check({id}){last=useAuthority('p',id,{finalReport:true,engineeringFingerprint:'same'});return null}
 await act(async()=>{root=create(element(Check,{id:'good'}))});
 assert.equal(last.geometryVerified,false);
 await act(async()=>{finish(version('good'))});
 assert.equal(last.geometryVerified,true);
 await act(async()=>{root.update(element(Check,{id:'moved'}))});
 assert.equal(last.geometryVerified,false);
 await act(async()=>{finish(version('moved',seats.map(s=>({...s,y:s.y-.9}))))});
 assert.ok(last.publication);
 assert.equal(last.geometryVerified,false);
 await act(async()=>{root.update(element(Check,{id:'missing'}))});
 assert.ok(last.publication);assert.equal(last.geometryVerified,false);
 root.unmount();
 const client=readFileSync('src/pages/RP22ClientReport.jsx','utf8');
 assert.match(client,/enabled: authority.geometryVerified && reportReady && !staleSavedReport/);
 assert.match(client,/activePageCount: authority.geometryVerified && readinessBase/);
 assert.match(client,/const exportIntegrity = authority.geometryVerified/);
 const technical=readFileSync('src/pages/RP22Report.jsx','utf8');
 assert.match(technical,/exportDisabled=\{!reportAuthority.geometryVerified/);
});
