import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assessOccurrence} from '../src/components/admin/system-health/guardianAssessment.js';
const check = error_detail => assessOccurrence({error_code:'REPORT_NARRATIVE_FAILED',error_detail});
for (const [expected,msg] of [
 ['product_role','extra_product: product_role_not_the_one_the_option_uses:Q4-3'],
 ['seat_scope','scope_mismatch: the_seating_area_needs_evidence_that_is_not_scoped_to_one_group'],
 ['p14_surplus','p14_surplus_promotion: text'],
 ['stale_report','stale Project Report. The design changed after it was generated.'],
 ['missing_parameter','missing Project Report parameter P13 in its evidence'],
 ['unknown','Request failed with status code 403']]) {
 test(expected,()=>assert.equal(check(msg).rule,expected));
}
test('measured fit',()=>assert.match(assessOccurrence({error_code:'DOCUMENT_GENERATION_FAILED',export_diagnostics:{fit:[{dir:'vertical',pg:1,v10:66}]}}).finding,/6\.6 mm/));
test('raw content stays local',()=>assert.ok(!JSON.stringify(check('p14_surplus_promotion: PRIVATE')).includes('PRIVATE')));
test('no tools or anonymous access',()=>{
 const config=JSON.parse(readFileSync(new URL('../base44/agents/adi_guardian.jsonc',import.meta.url)));
 assert.deepEqual(config.tool_configs,[]);
 assert.equal(config.allow_anonymous_access,false);
});
