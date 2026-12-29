import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runProposalCopyGeneration} from '../base44/shared/proposalGeneration/proposalGenerationRunner.js';
import {runReportDesignIntent} from '../base44/shared/reportDesignIntent/reportDesignIntentRunner.js';
import {buildProposalEvidence} from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import {redraftReviewedCopy} from '../base44/shared/proposalWriter/automaticRedraft.js';
import {draftReviewMessage} from '../base44/shared/proposalWriter/draftReviewMessage.js';
import {EVIDENCE_AT,option,seatScopes,twoOptions} from './fixtures/proposalEvidenceFixtures.mjs';
import {validDraft,amend} from './fixtures/proposalWriterFixtures.mjs';

const flag={enabled:true};
const extract=req=>JSON.parse(req.prompt.split('\n').find(line=>line.startsWith('{')&&line.includes('"evidence_pack"')&&line.includes('"contract_version"')));
const versions=[option('a',{values:{14:'124.33 dBC against 115 dBC, 9.33 dB'}})];
const pack=buildProposalEvidence({versions,generatedAt:EVIDENCE_AT});
const text='The loudspeakers behind the screen keep dialogue centred on the action. The subwoofers work together to give action scenes impact across the seating area.';
const draft=()=>({contract_version:2,pack_fingerprint:pack.pack_fingerprint,sections:[
 {section:'decision_summary',text,claim_ids:['claim_p14_supporting_result_01']},
 ...['spatial_resolution','dynamic_range','timbre_matching','system_products','subwoofer_system'].map(section=>({section,text:'',claim_ids:[]}))]});
async function report(outputs){
 const requests=[];
 const result=await runReportDesignIntent({flag,automaticRedraft:true,versionIds:['a'],now:EVIDENCE_AT,readEvidence:async()=>versions,
 sourceFingerprints:{engineeringFingerprint:'eng-1',calculationFingerprint:'calc-1',seatPriorityFingerprint:'seat-1'},
 invokeLLM:async req=>{requests.push(req);return JSON.stringify(outputs[requests.length-1])}});
 return {requests,result};
}

import {salesShortfall} from '../base44/shared/proposalWriter/writerDesignStageRules.js';
import {repairSalesCopy} from '../base44/shared/proposalWriter/documentPassageRepair.js';
const original='The side surrounds fall short of their peak output target at the reference seat.';
const softened='At high playback levels, the side surrounds cannot reproduce the full peaks of the most demanding effects around you.';
const positive='The subwoofers are designed to give the lowest notes in the score a physical presence.';
const dynamic=d=>d.sections.find(s=>s.section==='dynamic_range');
async function single(text,repair,area='p14'){
 const requests=[];
 let first=null;
 const attempt=await runProposalCopyGeneration({
   proposal:{id:'p',account_id:'owner',project_id:'project',proposal_type:'system_summary',selected_version_ids:['a']},
   readEvidence:async()=>[option('a')],automaticRedraft:true,flag,now:EVIDENCE_AT,
   invokeLLM:async req=>{
     requests.push(req);
     if(requests.length>1)return repair;
     const input=extract(req), d=validDraft(input);
     d.sections.find(s=>s.section==='what_changes').text='The surround loudspeakers are positioned alongside the seats.';
     dynamic(d).text=text;
     dynamic(d).claim_ids=input.allowed_claims.filter(c=>c.area===area).map(c=>c.claim_id);
     first=structuredClone(d);return d;
   }
 });
 return {attempt,requests,first};
}
test('Cinema B technical shortfall remains factual at the same seat and the report passes with one call',async()=>{
 const bad=draft();
 bad.sections[0].text+=' The side surrounds fall short of the minimum output required for the loudest surround passages at that seat.';
 const {requests,result}=await report([bad]);
 assert.equal(requests.length,1,JSON.stringify(result.correction?.initial_validation?.violations));
 assert.ok(result.ok);
 assert.match(result.record.text,/side surrounds do not reach the minimum output required for the loudest surround passages at that seat/);
 assert.deepEqual(result.correction.correction_output.sections[0].claim_ids,bad.sections[0].claim_ids);
});
for(const sentence of [original,softened,'The side surrounds have less capacity to reproduce the loudest effects.']){
 test('Sales omission preserves every other word and claim — '+sentence,async()=>{
  const {attempt,requests,first}=await single(positive+' '+sentence);
  assert.ok(attempt.valid,JSON.stringify(attempt.record.correction?.initial_validation?.violations));
  assert.equal(requests.length,1);
  assert.equal(attempt.record.correction.method,'omit');
  dynamic(first).text=positive;
  assert.deepEqual(attempt.record.correction.correction_output,first);
  assert.match(requests[0].prompt,/CLIENT PROPOSAL ONLY/);
  assert.doesNotMatch(requests[0].prompt,/A limitation that genuinely matters|Preserve material limitations|genuine shortfall against a requirement|State real limits plainly/);
 });
}
test('Only the rejected passage is requested and no other section can be overwritten',async()=>{
 const {attempt,requests,first}=await single(original,{changes:[{section:'dynamic_range',text:positive}]});
 assert.ok(attempt.valid);
 assert.equal(requests.length,2);
 assert.match(requests[1].prompt,/SALES PASSAGE ONLY/);
 assert.doesNotMatch(requests[1].prompt,/The side surrounds fall short/);
 assert.equal(attempt.record.correction.method,'rewrite');
 dynamic(first).text=positive;
 assert.deepEqual(attempt.record.correction.correction_output,first);
});
test('A repeated negative can only be replaced by the approved aim from cited bass evidence',async()=>{
 const {attempt,requests}=await single(original,{changes:[{section:'dynamic_range',text:softened}]});
 assert.equal(requests.length,2);
 assert.equal(attempt.record.correction?.method,'verified_aim');
 assert.ok(attempt.valid);
 assert.match(dynamic(attempt.record.correction.correction_output).text,/subwoofer design aims/);
});
test('No unsupported fallback, even when an unrelated edit is supplied',async()=>{
 const {attempt,requests}=await single(original,{changes:[{section:'decision_summary',text:positive}]},'p13');
 assert.equal(requests.length,2);
 assert.equal(attempt.valid,false);
});
test('Changed performance and guarantees cannot pass as repairs',async()=>{
 for(const text of ['The speakers deliver 199 dBC.','This eliminates all room modes.',softened]){
  const {attempt}=await single(original,{changes:[{section:'dynamic_range',text}]},'p13');
  assert.equal(attempt.valid,false,text);
 }
});
test('Never apply editorial omission to mixed factual, identity or scope violations',async()=>{
 for(const code of ['changed_parameter_value','changed_level','scope_mismatch','unsupported_claim','extra_product','schema_violation']){
  const check=await repairSalesCopy({input:{},validation:{valid:false,violations:[{code:'design_stage_commentary',detail:'design_stage_commentary:design_shortfall'}, {code}]}});
  assert.equal(check,null);
 }
});
test('Positive audible benefits remain eligible and euphemistic negatives are detected',()=>{
 assert.equal(salesShortfall('The side surrounds extend the soundtrack beyond the screen.'),false);
 assert.equal(salesShortfall('The bass gives film scores weight without overpowering dialogue.'),false);
 for(const s of [softened,'The side surrounds have a lower output ceiling.','The rear seats lack impact.','The speakers do not meet the target.'])assert.ok(salesShortfall(s),s);
});

test('Guard against accidental inversion in conditional Technical Report sentences',async()=>{
 const {neutralTechnicalCopy}=await import('../base44/shared/proposalWriter/documentPassageRepair.js');
 const sentence='The front speakers do not fall short of the required output.';
 const failures=[{section:'dynamic_range',sentence,code:'design_stage_commentary',detail:'design_stage_commentary:design_shortfall'}];
 assert.equal(neutralTechnicalCopy({sections:[{section:'dynamic_range',text:sentence}]},{valid:false,violations:failures}),null);
});
test('A failed factual repair stays blocked even when the section cites a bass result',async()=>{
 for(const text of ['This eliminates all room modes.','The subwoofers deliver 199 dBC.']){
  const {attempt}=await single(original,{changes:[{section:'dynamic_range',text}]});
  assert.equal(attempt.valid,false);
 }
});
test('Safe omission preserves paragraphs in the rest of the section',async()=>{
 const first='The screen speakers give voices a clear position in the picture.';
 const {attempt}=await single([first,original,positive].join('\n\n'));
 assert.equal(attempt.valid,true);
 assert.equal(dynamic(attempt.record.correction.correction_output).text,first+'\n\n'+positive);
});
