import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCompactWritingContext,buildCompactWriterPrompt,buildCompactEditorialContext,COMPACT_WRITER_PROFILE} from '../base44/shared/adiWriter/costControlledWriterPrompt.js';

function fixture() {
 const claims=[{claim_id:'claim-a',area:'spatial',statement:'Front group at primary seat',option:'A',scope:'primary',seat_count:1,level:2,basis:{classification:'verified',reason:'modelled'}},{claim_id:'claim-b',area:'bass',statement:'Option B bass result',option:'B',scope:'all',seat_count:3,level:3}];
 return {contract_version:1,allowed_claims:structuredClone(claims),section_requirements:[{section:'decision_summary',title:'The Design',word_limit:140,requirement:'Address the exact brief',requires_grounding:true}],evidence_pack:{pack_fingerprint:'frozen-fixture',mode:'comparison',options:[{version_id:'a',label:'A',facts:{room:{width:4600},system:{products:[{name:'Specific A',quantity:2}]},parameters:{unused_full_grid:'omit'},seat_scopes:{primary:{available:true,seat_count:1,raw_grid:'omit'}}}},{version_id:'b',label:'B',facts:{system:{products:[{name:'Specific B',quantity:4}]}}}],allowed_claims:claims,blocked_claims:[{block_id:'block-x',scope:'all',reason:'not assessed',prohibited:'measured performance'}],supporting_results:{status:'verified'},bass_claims:{authority:'bass only'}},editorial_brief:{supplied:true,client_brief:'Music and cinema'},installer_direction:{supplied:true,statements:['Retain the seating']},design_intent_scope:{version:'report'},design_geometry_context:{room:'square'},design_visual_context:{caption:'installation view'},product_sheet_guidance:{products:['Specific A','Specific B']},rp22_design_context:{principles:[{principle_id:'r',principle:'Keep scope',safe_use:'No invented numbers'}]},editorial_rules:{comparative:'Separate options'}};
}
test('all options, accepted claim IDs, blocked limits and designer context are retained without mutating full input',()=>{
 const input=fixture(), original=structuredClone(input), context=buildCompactWritingContext(input);
 assert.deepEqual(input,original);
 assert.deepEqual(context.allowed_claims.map(c=>c.claim_id),['claim-a','claim-b']);
 assert.equal(context.allowed_claims[0].scope,'primary');
 assert.equal(context.allowed_claims[1].scope,'all');
 assert.equal(context.allowed_claims[0].level,2);
 assert.equal(context.allowed_claims[0].seat_count,1);
 assert.equal(context.blocked_claims[0].prohibited,'measured performance');
 assert.equal(context.option_evidence.length,2);
 assert.deepEqual(context.option_evidence.map(o=>o.design_facts.system.products[0].name),['Specific A','Specific B']);
 assert.equal(context.editorial_brief.client_brief,'Music and cinema');
 assert.deepEqual(context.installer_direction.statements,['Retain the seating']);
 assert.deepEqual(context.product_sheet_guidance,input.product_sheet_guidance);
 assert.deepEqual(context.design_intent_scope,input.design_intent_scope);
 assert.deepEqual(context.design_geometry_context,input.design_geometry_context);
 assert.deepEqual(context.design_visual_context,input.design_visual_context);
 assert.ok(!JSON.stringify(context).includes('unused_full_grid'));
 assert.ok(!JSON.stringify(context).includes('raw_grid'));
});
test('an incomplete or mismatched claim inventory refuses generation before a request',()=>{
 const input=fixture();input.allowed_claims.pop();
 assert.throws(()=>buildCompactWritingContext(input),/inventory mismatch/);
 input.allowed_claims.push({claim_id:'different'});
 assert.throws(()=>buildCompactWritingContext(input),/inventory mismatch/);
 assert.throws(()=>buildCompactWritingContext({}),/complete writer input/);
});
test('prompt preserves strict identity, targeted correction, active section and selected guidance',()=>{
 const input=fixture();
 const prompt=buildCompactWriterPrompt({input,adiLanguage:'Selected authority only',correction:{needed:true,block:'Exact original correction'},briefRevision:{needed:true,sections:['decision_summary'],items:[{section:'decision_summary',requested:'Music'}],rule:'Keep accepted text'}});
 for(const value of ['frozen-fixture','Address the exact brief','Selected authority only','Exact original correction','Keep accepted text','claim-a','claim-b','block-x','contract_version','pack_fingerprint','claim_ids'])assert.ok(prompt.includes(value),value);
 assert.equal(COMPACT_WRITER_PROFILE,'cost-controlled-commercial-v1');
});
test('editorial review transmits only already cited claims, not the complete evidence again',()=>{
 const input=fixture(),draft={sections:[{section:'decision_summary',text:'Existing validated prose.',claim_ids:['claim-a']}]};
 const editor=buildCompactEditorialContext(input,draft);
 assert.deepEqual(editor.accepted_claims.map(c=>c.claim_id),['claim-a']);
 assert.equal(editor.blocked_claims[0].block_id,'block-x');
 assert.equal(editor.editorial_brief.client_brief,'Music and cinema');
 assert.equal(editor.installer_direction.statements[0],'Retain the seating');
 assert.ok(!Object.hasOwn(editor,'option_evidence'));
 assert.equal(editor.sections[0].requirement,'Address the exact brief');
});
