import test from 'node:test';
import assert from 'node:assert/strict';
import { scoredReportFailure } from '../base44/shared/proposalReportEvidenceReader.js';
const grade = { parameter_id: 13, state: 'scored', level: 'FAIL', authority_level: 'FAIL', raw_value: 94, value: '94 dBC', authority_fingerprint: 'eng:test' };
const check = (index, row) => scoredReportFailure({parameter_index:{P13:index},parameters:[row]},13);
test('verified below-level report retains FAIL', () => {
  assert.ok(check(grade, {...grade}));
  assert.equal(grade.level, 'FAIL');
});
test('absent or inconsistent failure evidence stays blocked', () => {
  for (const delta of [{level:'L1'}, {raw_value:null}, {raw_value:95}, {state:'unknown'}, {authority_fingerprint:'eng:different'}, {value:'95 dBC'}]) {
    assert.ok(!check({...grade,...delta},grade));
    assert.ok(!check(grade,{...grade,...delta}));
  }
});
