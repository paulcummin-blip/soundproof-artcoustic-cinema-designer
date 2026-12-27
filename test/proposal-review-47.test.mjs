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
  for(const [code,section,label] of [['design_stage_commentary','what_changes','The Sound'],['scope_mismatch','what_stays_same','The Picture']]){
    const v=[{code,section,detail:'private-text'}];
    assert.equal(policy(v).eligible,false);
    assert.ok(message(v,true).includes(label));
    assert.ok(!message(v,true).includes('private-text'));
    assert.doesNotMatch(message(v,true), /Rewrite with ADI/);
  }
  assert.equal(message([{section:'private-text'}],true),null);
});

test('Both protected project types enforce account boundaries on reads and controlled writes',async()=>{
  const {readFileSync}=await import('node:fs');
  function allows(rule,account,row){
    if(typeof rule==='boolean')return rule;
    if(rule.$and)return rule.$and.every(r=>allows(r,account,row));
    if(rule.$or)return rule.$or.some(r=>allows(r,account,row));
    if(rule.user_condition)return Object.entries(rule.user_condition).every(([k,v])=>account[k]===v);
    return Object.entries(rule).every(([k,v])=>{
      if(v==='{{user.data.account_id}}')return row[k]===account['data.account_id'];
      if(v?.$nin)return !v.$nin.includes(row[k]);
      if(v && Object.hasOwn(v,'$ne'))return row[k]!==v.$ne;
      throw Error('Unmodelled condition '+k);
    });
  }
  for(const name of ['Project','ProjectVersion']){
    const {rls}=JSON.parse(readFileSync('base44/entities/'+name+'.jsonc','utf8'));
    for(const level of ['FULL_ACCESS','SOUND_PROOF_ONLY']){
      const user={role:'user','data.account_id':'a','data.access_level':level,'data.soundproof_access_enabled':true};
      for(const controlled of [true,false]){
        const own={'data.account_id':'a','data.controlled_save':controlled};
        const other={...own,'data.account_id':'b'};
        assert.equal(allows(rls.read,user,own),true);
        for(const op of ['read','update','delete'])assert.equal(allows(rls[op],user,other),false);
        for(const op of ['update','delete'])assert.equal(allows(rls[op],user,own),!controlled);
      }
    }
  }
});
