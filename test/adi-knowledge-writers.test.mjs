import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ADI_SELECTION_FIXTURES, designIntentInputFor, proposalInputFor} from './fixtures/adiSelectionFixtures.mjs';
import {buildAdiLanguageBlock, ADI_LANGUAGE_BUDGET} from '../base44/shared/adiLanguage/index.js';
import {selectAdiKnowledge, ADI_KNOWLEDGE_SELECTION_LIMIT} from '../base44/shared/adiLanguage/adiKnowledge.js';
import {buildWriterPrompt} from '../base44/shared/proposalWriter/writerPromptBuilder.js';
for (const f of ADI_SELECTION_FIXTURES) for (const make of [proposalInputFor, designIntentInputFor]) {
  test(make.name+' '+f.id+' receives bounded context',()=>{
    const input=make(f), before=JSON.stringify(input);
    const {selection:s,block}=buildAdiLanguageBlock({input});
    const prompt=buildWriterPrompt({input});
    assert.ok(prompt.includes(block));
    assert.equal(prompt.split('ADI KNOWLEDGE. Optional background').length,2);
    assert.ok(s.knowledge_ids.length>0 && s.knowledge_ids.length<=ADI_KNOWLEDGE_SELECTION_LIMIT);
    assert.ok(s.subject_characters<=ADI_LANGUAGE_BUDGET[s.document].subjects);
    assert.equal(JSON.stringify(input),before);
    assert.equal(buildAdiLanguageBlock({input}).block,block);
    if(f.id==='G') assert.equal(s.knowledge_ids[0],'K-A01-03');
    if(f.id==='F') assert.equal(s.knowledge_ids[0],'K-A08-01');
    if(f.id==='D') assert.equal(s.knowledge_ids[0],'K-B14-01');
  });
}
const ids=(signals,stated={},sections=['decision_summary'])=>selectAdiKnowledge({signals,stated,sections}).map(k=>k.id);
// A record that depends on a recorded product is never offered on the strength
// of a claimed signal: 'unknown' and a model the catalogue does not know leave
// no product fact, so no product-dependent record may reach the writer.
const PRODUCT_DEPENDENT = ['K-B02-01','K-B04-01','K-B04-02','K-B04-03','K-C01-05','K-B08-01'];
test('product facts require recognised models',()=>{
  const signals={compact_room:true,array_model_specified:true};
  const unrecorded=ids(signals,{models:['unknown','SUB9-99'],subwoofers:1});
  assert.deepEqual(unrecorded.filter(id=>PRODUCT_DEPENDENT.includes(id)),[]);
  assert.ok(!ids(signals,{models:['EVOLVE 3-1']}).includes('K-B04-02'));
  assert.ok(ids(signals,{models:['EVOLVE 4-2']}).includes('K-B04-02'));
  assert.ok(ids(signals,{models:['SUB2-12'],subwoofers:1}).includes('K-C01-05'));
});
test('dialogue without projection and missing context',()=>{
  // The recorded priority leads the selection; general principles may follow it.
  assert.equal(ids({dialogue_priority:true})[0],'K-A01-03');
  assert.deepEqual(ids(null),[]);
  assert.deepEqual(ids({dialogue_priority:true},{},['presented_options']),[]);
});
test('all source keys resolve and exclude withheld records',()=>{
  const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
  const doc=read('docs/ADI_KNOWLEDGE.md');
  const keys=read('base44/shared/adiLanguage/adiKnowledge.js').match(/K-[ABC]\d\d-\d\d/g);
  assert.ok(keys.length>0);
  for(const id of keys) assert.match(doc.split('#### '+id+' ·')[1]?.split('\n')[1]||'',/Class\*\* K[1-4]/,id);
});

test('report opening sells verified strengths without routine geometry instructions',()=>{
  const f=ADI_SELECTION_FIXTURES[0];
  const prompt=buildWriterPrompt({input:designIntentInputFor(f)});
  assert.match(prompt,/commercial opening of the Technical Report/);
  assert.match(prompt,/Leave angles, grades and wall clearances/);
  assert.doesNotMatch(prompt,/State the figure, then the benefit|not a salesperson selling it|SEATING CLEARANCE \(RP22 Parameter 1\)/);
  assert.match(buildWriterPrompt({input:proposalInputFor(f)}),/SEATING CLEARANCE \(RP22 Parameter 1\)/);
});