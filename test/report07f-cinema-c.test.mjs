import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productScopeViolations} from '../base44/shared/proposalWriter/writerProductScope.js';
import {neutralTechnicalCopy} from '../base44/shared/proposalWriter/documentPassageRepair.js';
import {referencePositionScopeIssue} from '../base44/shared/proposalWriter/writerOutputTextRules.js';
const system={products_by_layer:{lcr:[{model:'Q4-3',quantity:3,role:'LCR'}]},products:[{area:'LCR',key:'lcr',value:'Q4-3 × 3'}]};
const input={evidence_pack:{options:[{version_id:'C',facts:{system}}]}};
const check=text=>productScopeViolations({input,text,citedOptionIds:['C'],oneOptionOnly:true});
for(const text of ['With five seats in each row, the Q4-3 array’s wide horizontal spread suits the width of the seating.',
  'The Q4-3’s wide horizontal dispersion suits the seating layout.','The Q4-3 has wide coverage.']){
  test(text,()=>assert.deepEqual(check(text),[]));
}
for(const text of ['The Q4-3 serves as a Front Wide.', 'The Q4-3 is used for the Wides.', 'The Q4-3 provides front wide coverage.',
  'The Q4-3 has wide dispersion as a wide channel.', 'The Q4-3 is a surround speaker.', 'Four Q4-3 speakers are specified.', 'The Q8-5 provides wide horizontal dispersion.']){
  test('Still reject '+text,()=>assert.ok(check(text).length));
}
const short='The surrounds fall short of their output target at the reference seat.';
const group='Bass response is assessed across all seats.';
const tech={design_intent_scope:{},allowed_claims:[{area:'p19',prediction_status:'published',claim_id:'id19'}]};
const repair=(sentence,authority)=>neutralTechnicalCopy({sections:[{section:'decision_summary',text:short+' '+sentence,claim_ids:['id19']}]},
  {valid:false,violations:[{section:'decision_summary',sentence:short,code:'design_stage_commentary',detail:'design_stage_commentary:design_shortfall'},
    {section:'decision_summary',sentence,code:'scope_mismatch',detail:referencePositionScopeIssue({sentence,scope:'all'})}]},authority);
test('A statement of assessment location can be corrected locally with the cited P19 authority',()=>{
 const row=repair(group,tech).sections[0];
 assert.equal(row.text,'The surrounds do not reach their output target at the reference seat. Bass response is assessed at the reference seating position.');
 assert.deepEqual(row.claim_ids,['id19']);
});
test('Never transfer actual results, use an uncited result or patch sales copy with technical limitations',()=>{
 for(const s of ['Bass response is even across all seats.','Bass response is assessed across all seats at Level 3.','P19 is excellent across all seats.']){
  assert.ok(referencePositionScopeIssue({sentence:s,scope:'all'}));
  assert.equal(repair(s,tech),null);
 }
 for(const authority of [undefined,{...tech,design_intent_scope:null},{...tech,allowed_claims:[]},{...tech,allowed_claims:[{...tech.allowed_claims[0],prediction_status:'blocked'}]}])assert.equal(repair(group,authority),null);
});
