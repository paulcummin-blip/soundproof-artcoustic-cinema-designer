import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareProposalBrief} from '../src/components/proposal/wizard/prepareProposalBrief.js';
import {makeBrief, currentBrief, writingBrief} from '../base44/shared/clientBrief.js';

const project = makeBrief({uses:'Films', priorities:'Clear dialogue'});
const saved = currentBrief(project);
const snapshot = JSON.stringify(project);
const draft = additions => writingBrief(project, {brief_revision:saved.revision, proposal_brief:additions});

test('prepare once, strip mail headers and keep approved project wording unchanged',async()=>{
  let count=0;
  const {additions}=await prepareProposalBrief({input:{source:'From: abc@example.com\nWe play games.\nPrivate margin 25%\nWe play games.',details:{priorities:'Discreet installation'}},saved,invoke:async body=>{
    count++;
    assert.equal(body.source,'We play games.');
    assert.equal(body.action,'interpret');
    assert.match(body.existing.priorities,/Clear dialogue\nDiscreet/);
    return {additions:{uses:'Gaming'},raw:'NEVER COPY',identity:{name:'ABC'}};
  }});
  assert.equal(count,1);
  assert.deepEqual(additions,{priorities:'Discreet installation',uses:'Gaming'});
  assert.match(draft(additions),/Films\nGaming/);
  assert.equal(JSON.stringify(project),snapshot);
});
test('file evidence is combined once and retrying a prepared draft performs no interpretation', async()=>{
  let calls=0;
  const {additions}=await prepareProposalBrief({input:{source:'A family room.',files:[1]},saved,
    invoke:async()=>({additions:{project:'Family room'}}),
    withDocuments:async(files,context,current)=>{calls++;assert.equal(current.project,'Family room');return {...current,considerations:'Timber finish'}}});
  assert.equal(calls,1);
  const second=await prepareProposalBrief({input:{details:additions},saved,invoke:assert.fail,withDocuments:assert.fail});
  assert.deepEqual(second.additions,additions);
  assert.match(draft(second.additions),/Timber finish/);
});
test('unknown points require review and never enter the proposal text',async()=>{
  const result=await prepareProposalBrief({input:{source:'We like films.'},saved,invoke:async()=>({additions:{},review:'Check seating'})});
  assert.equal(result.review,'Check seating');
  assert.doesNotMatch(draft(result.additions),/Check seating/);
});
test('empty or manual input never needs a provider',async()=>{
  for(const details of [{},{uses:'Gaming'}]){
    const result=await prepareProposalBrief({input:{details},saved,invoke:assert.fail});
    assert.deepEqual(result.additions,details);
  }
  assert.equal(writingBrief(project,{without_brief:true,proposal_brief:{uses:'Games'}}),'');
});
test('faults do not fall back to an unbriefed proposal',async()=>{
  await assert.rejects(prepareProposalBrief({input:{source:'abc@example.com'},saved,invoke:assert.fail}),/NOTES/);
  await assert.rejects(prepareProposalBrief({input:{source:'Games'},saved,invoke:async()=>{throw Error('unavailable')}}),/unavailable/);
  await assert.rejects(prepareProposalBrief({input:{files:[1]},saved,withDocuments:async()=>{throw Error('bad document')}}),/bad document/);
  await assert.rejects(prepareProposalBrief({input:{source:'Films'},saved,invoke:async()=>({additions:{}})}),/EMPTY/);
});
test('server refuses stale, unbound, private and legacy free-text context',()=>{
  for(const brief_revision of ['old',undefined])assert.throws(()=>writingBrief(project,{proposal_brief:{uses:'Music'},brief_revision}),/STALE/);
  assert.throws(()=>draft({uses:'abc@example.com'}),/INVALID/);
  assert.throws(()=>draft({uses:'a'.repeat(3000)}),/INVALID/);
  assert.throws(()=>writingBrief(project,{client_brief:'raw mail'}),/STALE/);
  assert.equal(JSON.stringify(project),snapshot);
});
test('the creator keeps one action and a proposal-only brief',()=>{
  const form=readFileSync('src/components/proposal/wizard/ProposalBriefForm.jsx','utf8');
  const wizard=readFileSync('src/components/proposal/CreateProposalWizard.jsx','utf8');
  assert.doesNotMatch(form,/Create Brief with ADI|Save Brief|localStorage|sessionStorage/);
  assert.match(wizard,/if \(generationInFlightRef.current/);
  assert.ok(wizard.indexOf('await prepareProposalBrief') < wizard.indexOf("invoke('generateProposal'"));
  assert.match(wizard,/if \(result.review\)/);
  assert.doesNotMatch(wizard,/action:\s*'save'|proposal_brief:\s*input.source/);
});
