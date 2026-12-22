import test from 'node:test';
import assert from 'node:assert/strict';
import { seatGroupResults } from '../src/components/report/seatGroupResults.js';
import { buildProposalEvidence } from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import { EVIDENCE_AT, option } from './fixtures/proposalEvidenceFixtures.mjs';
import { buildDesignIntentWriterInput } from '../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
const row = (level,priority='primary') => ({level,priority});
test('separate floors',()=>assert.deepEqual(seatGroupResults([row('L4'),row('L3'),row('L2','secondary')]).map(g=>g.result),['no lower than Level 3','no lower than Level 2']));
test('missing, excluded, failed',()=>{
 assert.deepEqual(seatGroupResults([{level:'L4'}]),[]);
 assert.deepEqual(seatGroupResults([row('N/A')]),[]);
 assert.equal(seatGroupResults([row('L3'),row('FAIL')])[0].result,'below Level 1');
 assert.equal(seatGroupResults([row('L3'),row('—')])[0].result,'assessment incomplete');
});
for (const model of ['Spitfire Q4-3','EVOLVE 3-1']) test(model,()=>{
 const versions=[JSON.parse(JSON.stringify(option('a')).replaceAll('Q8-5',model))];
 const pack=buildProposalEvidence({versions,generatedAt:EVIDENCE_AT});
 const input=buildDesignIntentWriterInput({pack});
 const check=val=>assert.equal(JSON.stringify(val).includes('fixed quasi line array'),model.startsWith('Spitfire'));
 check(input.section_requirements.find(s=>s.section==='system_products'));
 check(buildWriterPrompt({input}));
});
