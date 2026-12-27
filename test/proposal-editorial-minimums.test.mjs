import test from 'node:test';
import assert from 'node:assert/strict';
import {proposalSeatMinimums} from '../src/components/proposal/print/proposalSeatMinimums.js';
import {runProposalCopyGeneration} from '../base44/shared/proposalGeneration/proposalGenerationRunner.js';
import {option,EVIDENCE_AT,twoOptions} from './fixtures/proposalEvidenceFixtures.mjs';
import {validDraft} from './fixtures/proposalWriterFixtures.mjs';
function fixture(){
 const seats=['primary','primary','secondary'].map((priority,id)=>({id:String(id+1),priority,results:{}}));
 const rows=Array.from({length:21},(_,i)=>({parameter_id:i+1,level:'L4'}));
 for(const s of seats)for(const i of [1,4,5,6,9,10,16,17,20])s.results['p'+i]={level:'L4'};
 return {pillar_evidence:{seats,states:rows.map(r=>({id:r.parameter_id,state:'scored'}))},
   seats,report_parameters:rows,seat_scopes:{primary:{available:true,seat_count:2},secondary:{available:true,seat_count:1}}};
}
test('P16 affects timbre only, exact lowest grade wins independently in each group',()=>{
 const f=fixture(); f.seats[1].results.p16.level='L3';f.seats[2].results.p17.level='L2';
 f.report_parameters[14].level=f.report_parameters[20].level='FAIL';
 const x=proposalSeatMinimums(f);
 assert.deepEqual(x.timbre_matching,[{group:'primary',level:'L3'},{group:'secondary',level:'L2'}]);
 assert.equal(x.dynamic_range[0].level,'L4');
});
test('thresholds inclusive; below, failed and unconfirmed groups suppressed',()=>{
 const f=fixture();f.seats[0].results.p4.level='L2';f.seats[2].results.p1.level='L1';
 f.report_parameters[11].level='FAIL'; f.seats[0].results.p20.status='provisional';
 f.seats[2].results.p16.level='FAIL';
 assert.deepEqual(proposalSeatMinimums(f),{});
});
test('a low Primary-only P19 prevents a Secondary-only line',()=>{
 const f=fixture();f.report_parameters[18].level='L1';
 assert.equal(proposalSeatMinimums(f).timbre_matching,undefined);
 f.seats.pop();assert.equal(proposalSeatMinimums(f).timbre_matching,undefined);
});
test('incomplete evidence is silent; room, seat and scope stay distinct',()=>{
 const f=fixture(); delete f.seats[0].results.p5;f.report_parameters[17].level='L2';
 assert.equal(proposalSeatMinimums(f).spatial_resolution,undefined);
 assert.equal(proposalSeatMinimums(f).timbre_matching,undefined);
 assert.deepEqual(proposalSeatMinimums(f,true),{});assert.deepEqual(proposalSeatMinimums({}),{});
 f.seats[1].priority=null;assert.deepEqual(proposalSeatMinimums(f),{});
});
test('room-wide Dynamic Range requires a qualifying Primary before mentioning Secondary',()=>{
 const f=fixture();f.report_parameters[13].level='L2';
 assert.equal(proposalSeatMinimums(f).dynamic_range,undefined);
 f.report_parameters[13].level='L3';
 assert.deepEqual(proposalSeatMinimums(f).dynamic_range,[{group:'primary',level:'L3'},{group:'secondary',level:'L3'}]);
 f.seat_scopes.secondary.available=false;
 assert.deepEqual(proposalSeatMinimums(f).dynamic_range,[{group:'primary',level:'L3'}]);
});
test('Cable Smart category minimums show both Spatial groups and omit the other two lines',()=>{
 const f=fixture();
 for(const seat of f.seats)seat.results.p5.level='L3';
 f.report_parameters[11].level='L2';f.report_parameters[12].level='L1';
 f.report_parameters[13].level='L2';f.report_parameters[17].level='L2';
 assert.deepEqual(proposalSeatMinimums(f),{spatial_resolution:[{group:'primary',level:'L3'},{group:'secondary',level:'L3'}]});
});
test('no category can show Secondary without a verified Primary, and Primary may stand alone',()=>{
 const f=fixture(); f.seat_scopes.primary.available=false;
 assert.deepEqual(proposalSeatMinimums(f),{});
 f.seat_scopes.primary.available=true;
 f.seats[2].results.p1.level='L1';delete f.seats[2].results.p16;
 const x=proposalSeatMinimums(f);
 assert.deepEqual(x.spatial_resolution,[{group:'primary',level:'L4'}]);
 assert.deepEqual(x.timbre_matching,[{group:'primary',level:'L4'}]);
});
async function generate(review,comparison=false){
 let calls=0,initial;
 const r=await runProposalCopyGeneration({proposal:{id:'p',account_id:'owner',project_id:'pr',proposal_type:comparison?'comparison':'system_summary',selected_version_ids:comparison?['a','b']:['a']},
 readEvidence:async()=>comparison?twoOptions():[option('a')],automaticRedraft:true,editorialReview:true,flag:{enabled:true},now:EVIDENCE_AT,
 invokeLLM:async req=>{
   if(++calls===1){
     const input=JSON.parse(req.prompt.split('\n').find(l=>l.startsWith('{')&&l.includes('"evidence_pack"')&&l.includes('"contract_version"')));
     initial=validDraft(input);
     if(!comparison)initial.sections.find(s=>s.section==='what_changes').text='The surround loudspeakers are positioned alongside the seats.';
     return initial;
   }
   if(!req.prompt.includes('FINAL EDITORIAL REVIEW')||!req.prompt.includes(JSON.stringify(initial)))return null;
   return review(initial);
 }});
 assert.equal(calls,2);assert.ok(r.valid,JSON.stringify(r.validation_errors)?.slice(0,250));assert.equal(r.generation_number,1);
 return {r,initial};
}
test('valid editorial amendment is checked across the complete draft and recorded once',async()=>{
 const {r}=await generate(()=>({changes:[{section:'what_changes',text:'The surround loudspeakers sit alongside the seats.'}]}));
 assert.equal(r.editorial.status,'revised');assert.deepEqual(r.editorial.changed,['what_changes']);
 assert.equal(r.record.gpt_output.sections.find(s=>s.section==='what_changes').text,'The surround loudspeakers sit alongside the seats.');
});
test('unchanged comparison keeps original exactly',async()=>{
 const {r,initial}=await generate(()=>({changes:[]}),true);assert.equal(r.editorial.status,'unchanged');assert.deepEqual(r.record.gpt_output,initial);
});
for(const [kind,review] of Object.entries({
 'unsupported claim':()=>({changes:[{section:'timbre_matching',text:'The primary seats gain total immunity from room modes.'}]}),
 'injected grade':()=>({changes:[{section:'overall_design',text:'All seats achieve Level 4.'}]}),
 'unknown section':()=>({changes:[{section:'other',text:'Remove the original.'}]}),
 'reader unavailable':()=>{throw Error('timeout')}
}))test(kind+' cannot displace the verified draft',async()=>{
 const {r,initial}=await generate(review);assert.deepEqual(r.record.gpt_output,initial);assert.notEqual(r.editorial.status,'revised');
});
