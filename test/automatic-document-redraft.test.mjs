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
const excess=input=>{
 const draft=validDraft(input);
 draft.sections.find(s=>s.section==='what_stays_same').text+=' This eliminates all room modes.';
 return draft;
};
test('one unsupported promise is removed with the complete original evidence and no new writer call',async()=>{
 const {attempt,prompts}=await proposal([excess]);
 assert.equal(prompts.length,1,JSON.stringify(attempt.record?.correction?.initial_validation?.violations)?.slice(0,370));
 assert.equal(attempt.valid,true);
 assert.equal(attempt.record.correction.reason,'removed_unsupported_benefit');
 assert.deepEqual(attempt.record.correction.correction_output,validDraft(extract(prompts[0])));
});
test('even a fresh draft must pass validation after removing an unsupported promise',async()=>{
 const {attempt,prompts}=await proposal([refused,excess]);
 assert.equal(prompts.length,2);assert.equal(attempt.valid,true);
 assert.equal(attempt.record.correction.removed_unsupported_benefit,true);
 assert.deepEqual(attempt.record.correction.correction_output,validDraft(extract(prompts[0])));
});
const extract=req=>JSON.parse(req.prompt.split('\n').find(line=>line.startsWith('{')&&line.includes('"evidence_pack"')&&line.includes('"contract_version"')));
const refused=input=>amend(input,{section:'what_stays_same',sentence:'The screen improves with this option and the seating improves as well.',claim_ids:input.allowed_claims.filter(x=>['screen_size','seating'].includes(x.area)&&x.kind==='shared_result').map(x=>x.claim_id)});
async function proposal(answers){
 let reads=0;
 const prompts=[];
 const attempt=await runProposalCopyGeneration({
   proposal:{id:'p',account_id:'owner',project_id:'project',proposal_type:'comparison',selected_version_ids:['a','b']},
   projectId:'project',accountId:'owner',user:{full_name:'Dealer'},flag,now:EVIDENCE_AT,
   readEvidence:async()=>{reads++;return twoOptions()},automaticRedraft:true,
   invokeLLM:async req=>{const i=prompts.length;prompts.push(req);return answers[i](extract(req))}
 });
 assert.equal(reads,1);
 return {attempt,prompts};
}
test('full proposal discards unsupported gain and validates a fresh draft on the one frozen pack',async()=>{
 const {attempt,prompts}=await proposal([refused,validDraft]);
 assert.equal(prompts.length,2);
 assert.deepEqual(extract(prompts[0]),extract(prompts[1]));
 assert.match(prompts[1].prompt,/INDEPENDENT DRAFT/);
 assert.doesNotMatch(prompts[1].prompt,/The screen improves with this option and the seating improves as well/);
 assert.ok(attempt.valid,JSON.stringify(attempt.validation_errors)?.slice(0,460));
 assert.equal(attempt.record.correction.reason,'automatic_redraft');
 assert.ok(attempt.record.correction.eligible_rule_ids.includes('invented_benefit'));
 assert.equal(attempt.record.correction.succeeded,true);
 assert.equal(attempt.generation_number,1);
});
test('valid first draft needs one call; second rejection never returns a valid record',async()=>{
 const ok=await proposal([validDraft]);assert.equal(ok.prompts.length,1);assert.ok(ok.attempt.valid);
 const bad=await proposal([refused,refused]);assert.equal(bad.prompts.length,2);assert.equal(bad.attempt.valid,false);
 assert.equal(bad.attempt.record.correction.succeeded,false);
});
test('provider error is not a validation retry',async()=>{
 const {attempt,prompts}=await proposal([()=>{throw Error('provider unavailable')}]);assert.equal(prompts.length,1);assert.equal(attempt.valid,false);
});
test('same proposal can recover after an unsuccessful style correction without a loop',async()=>{
 const bad=input=>amend(input,{section:'what_changes',sentence:'Furthermore, the design has changed.'});
 const {attempt,prompts}=await proposal([bad,bad,validDraft]);assert.equal(prompts.length,3);assert.ok(attempt.valid);assert.ok(attempt.record.correction.prior_wording);
});
test('private validation details never enter a fresh request; identity, time and unknown rules stop cleanly',async()=>{
 let calls=0;
 const input=extract((await proposal([validDraft])).prompts[0]);
 const run=(code,detail,age=0)=>redraftReviewedCopy({input,startedAt:Date.now()-age,violations:[{code,detail,section:'timbre_matching'}],
   invokeLLM:async req=>{calls++;assert.doesNotMatch(req.prompt,/SECRET_DRAFT/);assert.match(req.prompt,/timbre_matching/);return validDraft(input)}});
 for(const args of [['schema_violation','wrong_pack_fingerprint'],['unknown',''],['scope_mismatch','',210000]]) assert.equal(await run(...args),null);
 assert.ok((await run('invented_benefit','SECRET_DRAFT')).provider.received);assert.equal(calls,1);
});

test('single design rejects a Timbre Matching invented benefit then passes on the saved seat evidence', async()=>{
  const opts=option('a',{levels:{19:'L4',20:'L4'},values:{19:'1 dB',20:'2 dB'},
    seatScopes:seatScopes({primary:{p20:'L4'},secondary:{p20:'L1'},primarySeats:2,secondarySeats:2})});
  let calls=0;
  const answer=await runProposalCopyGeneration({
    proposal:{id:'p',account_id:'owner',project_id:'pr',proposal_type:'system_summary',selected_version_ids:['a']},
    readEvidence:async()=>[opts], automaticRedraft:true,flag,now:EVIDENCE_AT,
    invokeLLM:async req=>{
      const input=extract(req), d=validDraft(input);
      d.sections.find(s=>s.section==='what_changes').text='The surround loudspeakers are positioned alongside the seats.';
      if(++calls===1) {
        const t=d.sections.find(s=>s.section==='timbre_matching');
        t.text='The primary seats gain total immunity from room modes.';
        t.claim_ids=[input.allowed_claims.find(c=>c.claim_id.includes('p20_primary')).claim_id];
      } else assert.doesNotMatch(req.prompt,/total immunity/);
      return d;
    }});
  assert.equal(calls,2);
  assert.ok(answer.valid);
  assert.deepEqual(answer.correction.eligible_rule_ids,['invented_benefit']);
  assert.equal(answer.record.correction.initial_validation.violations[0].section,'timbre_matching');
  assert.doesNotMatch(JSON.stringify(answer.record.gpt_output),/total immunity/);
});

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
test('Technical Report checks all six sections again on a fresh response',async()=>{
 const bad=draft();bad.sections.pop();
 const {requests,result}=await report([bad,draft()]);
 assert.equal(requests.length,2);assert.ok(result.ok,JSON.stringify(result.validation_errors)?.slice(0,400));
 assert.equal(result.record.text,text);assert.equal(result.correction.succeeded,true);
 const again=await report([bad,bad]);assert.equal(again.requests.length,2);assert.equal(again.result.ok,false);
 const newError=draft();newError.sections[0].text+=' The system delivers 199 dBC.';
 const changed=await report([bad,newError]);assert.equal(changed.result.ok,false);assert.equal(changed.requests.length,2);
});
test('production routes request background review, dealer UI does not request a manual rewrite',()=>{
 for (const path of ['functions/generateProposal/entry.ts','functions/generateProposalCopy/entry.ts','shared/reportDesignIntent/buildReportDesignIntentAttempt.js'])
  assert.match(readFileSync('base44/'+path,'utf8'),/automaticRedraft: (true|!prepareOnly)/);
 const ui=readFileSync('src/components/proposal/wizard/GenerateStep.jsx','utf8');
 assert.doesNotMatch(ui,/Rewrite with ADI|onRewriteWithAdi|Edit Manually/);
 assert.match(ui,/role="timer"/);
 assert.doesNotMatch(draftReviewMessage([{code:'invented_benefit',section:'timbre_matching'}],true),/Rewrite with ADI/);
});