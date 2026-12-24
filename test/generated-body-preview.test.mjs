import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareGeneratedBody,reconcileGeneratedBodies} from '../base44/shared/proposalEdit/generatedBody.js';
import {naturalWritingReferenceBlock} from '../base44/shared/proposalWriter/writerNaturalWritingStandard.js';
const source='<p>The picture-related sound is clear.</p>';
const saved=prepareGeneratedBody(source);
const key='system_design_summary';
function compare(body,current=source,edited=null) {
  const original=new Map([[key,source]]), copy=new Map([[key,current]]);
  reconcileGeneratedBodies([{section_type:key,body,last_user_edited_at:edited}],original,copy);
  return [original.get(key),copy.get(key)];
}
test('compact recognises the exact generation clean-up',()=>{
  assert.equal(saved,'<p>The screen sound is clear.</p>');
  assert.deepEqual(compare(saved),[saved,saved]);
});
test('unapproved changes and edited bodies keep the original check',()=>{
  assert.deepEqual(compare(saved+' extra'),[source,source]);
  assert.deepEqual(compare(saved,source,'today'),[source,source]);
  assert.deepEqual(compare(source),[source,source]);
});
test('a later valid edit stays authoritative',()=>assert.deepEqual(compare(saved,'changed'),[saved,'changed']));
test('writer examples explain a choice and avoid assuming viewing comfort',()=>{
  assert.match(naturalWritingReferenceBlock(),/promise viewing comfort/);
  assert.match(naturalWritingReferenceBlock(),/space behind that row/);
});
