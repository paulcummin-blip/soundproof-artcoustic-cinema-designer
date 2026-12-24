import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readProjectOptionGuidance as guidance} from '../base44/shared/proposalWriter/readProjectOptionGuidance.js';
import {draftReviewMessage as message} from '../base44/shared/proposalWriter/draftReviewMessage.js';
import {isEligibleForWordingCorrection as policy} from '../base44/shared/proposalWriter/writerCorrectionPolicy.js';
test('Option guidance requires the same project, owner and permitted version',async()=>{
  const own={account_id:'a',project_id:'p',comparison_option_label:'One',comparison_enabled:true,file_url:'fixture'};
  let calls=0;
  const api=rows=>({ProposalAsset:{filter:async q=>{calls++;assert.deepEqual(q,{account_id:'a',project_id:'p'});return [...rows,{...own,comparison_option_label:'Two'}]}}});
  assert.equal(await guidance(api([own]),'p',['v']),null);
  assert.equal(calls,0);
  for(const change of [{account_id:'b'},{account_id:null},{project_id:'q'},{scope:'version',version_id:'z'},{usage:'do_not_use'}])
    assert.equal(await guidance(api([{...own,...change}]),'p',['v'],'a'),null);
  assert.ok(await guidance(api([own]),'p',['v'],'a'));
});
test('Show safe titles, never raw draft content or unrecognised labels',()=>{
  for(const [code,section,label] of [['design_stage_commentary','what_changes','Why This Specification'],['scope_mismatch','what_stays_same','Design Overview']]){
    const v=[{code,section,detail:'private-text'}];
    assert.equal(policy(v).eligible,false);
    assert.ok(message(v,true).includes(label));
    assert.ok(!message(v,true).includes('private-text'));
  }
  assert.equal(message([{section:'private-text'}],true),null);
});
