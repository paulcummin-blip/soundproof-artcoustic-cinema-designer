import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesSavedGeometry, sameOccupiedGeometry } from '../src/components/engineering/savedGeometryAuthority.js';
const seats = [3,4].flatMap((n,r)=>Array.from({length:n},(_,c)=>({id:'r'+r+'c'+c,rowNumber:r+1,x:2.25+(c-(n-1)/2)*0.6,y:3.2843756179069703+r*1.8,z:1.2+r*0.4,priority:Math.abs(c-(n-1)/2)<=0.5?'primary':'secondary'})));
const version = {id:'v',project_id:'p',design_state:{seating_positions:seats, screen_front_plane_m:0.275, screen_size:130}};
const room = {id:'p',room_width:4.5,room_length:6,room_height:2.5};
const report = {seatingPositions:seats,report_project:{...room,...version.design_state}};
const admit=(r=report,v=version,p=room)=>matchesSavedGeometry('p','v',v,r,p);
test('exact saved geometry survives sort and legacy flags',()=>{
 assert.equal(admit(),true);
 assert.equal(sameOccupiedGeometry(seats,seats.map(x=>({...x,isPrimary:true})).reverse()),true);
});
for(const [field,change] of Object.entries({y:-0.9,x:0.01,z:0.05,rowNumber:1}))test('changed '+field+' blocks both frozen and live report facts',()=>{
 const wrong=seats.map(s=>({...s,[field]:s[field]+change}));
 assert.equal(admit({...report,seatingPositions:wrong}),false);
 assert.equal(admit({...report,report_project:{...report.report_project,seating_positions:wrong}}),false);
});
test('version id, scope, priorities and duplicate IDs',()=>{
 assert.equal(admit(report,{...version,id:'v2'}),false);
 assert.equal(admit(report,{...version,project_id:'q'}),false);
 assert.equal(sameOccupiedGeometry(seats,[...seats.slice(0,-1),seats[0]]),false);
 assert.equal(sameOccupiedGeometry(seats,seats.map(s=>({...s,priority:'secondary'}))),false);
 assert.equal(sameOccupiedGeometry([],[]),false);
});
test('screen depth, RSP mode and room dimensions invalidate previous evidence',()=>{
 for(const delta of [{screen_front_plane_m:0.102},{rsp_mode:'manual_position'},{screen_size:120}])assert.equal(admit(report,{...version,design_state:{...version.design_state,...delta}}),false);
 assert.equal(admit(report,version,{...room,room_length:6.1}),false);
});