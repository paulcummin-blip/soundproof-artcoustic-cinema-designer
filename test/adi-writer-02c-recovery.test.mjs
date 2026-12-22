import test from 'node:test';
import assert from 'node:assert/strict';
import { callOpenAiProvider } from '../base44/shared/adiWriter/openAiProvider.js';
import { buildConciseWriterPrompt } from '../base44/shared/adiWriter/conciseWriterPrompt.js';
import { recordCandidate } from '../base44/shared/adiWriter/evaluationRound.js';
import { blindRound } from '../base44/shared/adiWriter/blindAcceptance.js';
const call = (content, status='completed') => callOpenAiProvider({apiKey:'mock',model:'gpt-6.3',prompt:'test',fetchImpl:async()=>({ok:true,status:200,json:async()=>({status,output:[{type:'reasoning'},{type:'message',role:'assistant',content}]})})});
const parts=['{"sections":','[]}'].map(text=>({type:'output_text',text}));
test('reads raw assistant content in order',async()=>assert.equal((await call(parts)).output,'{"sections":[]}'));
test('refusals and partial text stay unavailable',async()=>{
 assert.equal((await call([...parts,{type:'refusal'}])).received,false);
 assert.equal((await call(parts,'incomplete')).received,false);
});
const draft={contract_version:7,pack_fingerprint:'fp-check',sections:[{section:'decision_summary',text:'Example',claim_ids:['private-claim']}]};
test('brief explicitly provides required metadata',()=>{
 const prompt=buildConciseWriterPrompt({input:{contract_version:7,evidence_pack:{pack_fingerprint:'fp-check'},section_requirements:draft.sections}});
 assert.ok(prompt.includes('"contract_version":7,"pack_fingerprint":"fp-check"'));
});
test('only the server keeps the validated editing source',()=>{
 const round=recordCandidate({order:[{code:'V'}],results:{}},'V',{valid:true,draft,sections:draft.sections});
 assert.deepEqual(round.results.V.validated_draft,draft);
 assert.doesNotMatch(JSON.stringify(blindRound(round)),/private-claim|fp-check/);
});
