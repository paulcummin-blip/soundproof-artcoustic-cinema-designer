import test from 'node:test';
import assert from 'node:assert/strict';
import {readTranslationHistory} from '../base44/shared/international/archive.js';
import {MASTER,DOCUMENTS} from '../base44/shared/international/policy.js';
for(const type of DOCUMENTS)test('Translation history accepts Base44 cursor pages for '+type,async()=>{
 const master={type,accountId:'one',projectId:'p',id:'d',revision:'r',locale:MASTER,accepted:true};
 const store={AdiTranslationRevision:{filter:async(q,o)=>{
   assert.equal(q.account_id,'one');assert.equal(q.project_id,'p');assert.equal(q.document_id,'d');
   return typeof o==='object'?{items:[{id:'v1'}],has_more:false}:[{id:q.id}];
 }}};
 const rows=await readTranslationHistory(store,master,'da');
 assert.deepEqual(rows.map(row=>row.id),['v1']);
 assert.deepEqual(await readTranslationHistory(store,master,'da','v1'),[{id:'v1'}]);
});
