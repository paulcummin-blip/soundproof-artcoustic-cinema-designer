import test from 'node:test';
import assert from 'node:assert/strict';
import { sheetContext } from '../base44/shared/productSheetContext.js';
import { buildProposalEvidence } from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import { EVIDENCE_AT, option } from './fixtures/proposalEvidenceFixtures.mjs';
import { buildDesignIntentWriterInput } from '../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
const data=value=>({options:[{facts:{system:{products:[{value}]}}}]});
const models=['EVOLVE 1-1','EVOLVE 2-1','EVOLVE 3-1','EVOLVE 4-2','EVOLVE 6-3','EVOLVE 8-4','ARCHITECT 2-1','SUB 2-12','SUB 3-12','ABFUSER',...['S 1094','M 1227','L 1449','XL 1672','XXL 1904','XXXL 2180'].map(x=>'MULTI SOUNDBAR '+x)];
test('16 distinct sources',()=>assert.equal(new Set(sheetContext(data(models.join(' + '))).product_sheet_guidance.models.map(x=>x.source)).size,16));
test('unknown, ambiguous and comparison inputs',()=>{
 for(const v of ['SUB4-12','MULTI MONO','EVOLVE 3-10','MULTI SOUNDBAR S 1449']) assert.deepEqual(sheetContext(data(v)),{});
 assert.deepEqual(sheetContext({options:data('ABFUSER').options.concat(data('EVOLVE 3-1').options)}),{});
});
for(const build of [buildWriterInput,buildDesignIntentWriterInput]) test(build.name,()=>{
 const versions=[JSON.parse(JSON.stringify(option('a')).replaceAll('Q8-5','EVOLVE 3-1'))];
 const pack=buildProposalEvidence({versions,generatedAt:EVIDENCE_AT});
 const input=build({pack});
 const prompt=JSON.stringify(buildWriterPrompt({input}));
 assert.match(prompt,/SL EVOLVE 3-1.pdf/);
 assert.match(prompt,/required sound level at the listening distance/);
 assert.doesNotMatch(prompt,/SL EVOLVE 8-4.pdf/);
});
test('performance before fit, arrays only where confirmed',()=>{
 for(const value of ['EVOLVE 3-1','SL EVOLVE 1-1','Artcoustic EVOLVE 2-1 × 4']){
  const g=sheetContext(data(value)).product_sheet_guidance;
  assert.match(g.selection,/Available SPL is a separate limit/);
  assert.equal(g.arrayNote,undefined);
 }
 for(const value of ['Spitfire Q4-3','Q8-5 x 3','EVOLVE 6-3']){
  assert.match(sheetContext(data(value)).product_sheet_guidance.arrayNote,/directivity/);
 }
 assert.equal(sheetContext(data('SUB2-12')).product_sheet_guidance.selection,undefined);
});
