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
 for(const v of ['SUB5-12','MULTI MONO','EVOLVE 3-10','MULTI SOUNDBAR S 1449']) assert.deepEqual(sheetContext(data(v)),{});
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
for(const [name,page] of [['Q4-3',5],['Q6-3',8],['Q4-5',11],['Q8-5',14]]) test('manual '+name,()=>{
 const g=sheetContext(data('Artcoustic Spitfire '+name+' × 3')).product_sheet_guidance;
 assert.deepEqual(g.models.map(m=>m.page),[page]);
 assert.doesNotMatch(JSON.stringify(g),/5\.25|\d+ dB/);
 if(name.endsWith('-5')) assert.match(g.specifications[0].drivers,/5\.5”/);
 for(const build of [buildWriterInput,buildDesignIntentWriterInput]){
  const versions=[JSON.parse(JSON.stringify(option('a')).replaceAll('Q8-5',name))];
  const input=build({pack:buildProposalEvidence({versions,generatedAt:EVIDENCE_AT})});
  assert.match(JSON.stringify(buildWriterPrompt({input})),/One-metre ratings are reference data only/);
 }
});
test('EVOLVE manual never extends the catalogue or exposes ratings',()=>{
 for(const name of ['EVOLVE 1 ARRAY','EVOLVE 12-6','EVOLVE 16-8','EVOLVE 24-12']) assert.deepEqual(sheetContext(data(name)),{});
 for(const [i,name] of ['1','1-1','2-1','3-1','4-2','6-3','8-4'].entries()){
  const g=sheetContext(data('SL EVOLVE '+name+' × 3')).product_sheet_guidance;
  assert.equal(g.models[0].page,[9,11,12,13,14,15,16][i]);
  assert.equal(Boolean(g.etaa),i>=4);
  assert.doesNotMatch(JSON.stringify(g),/\d+ dB/);
 }
 assert.equal(sheetContext(data('Q4-3')).product_sheet_guidance.etaa,undefined);
});
for(const build of [buildWriterInput,buildDesignIntentWriterInput]) test('ETAA in '+build.name,()=>{
 const versions=[JSON.parse(JSON.stringify(option('a')).replaceAll('Q8-5','EVOLVE 6-3'))];
 const input=build({pack:buildProposalEvidence({versions,generatedAt:EVIDENCE_AT})});
 const prompt=JSON.stringify(buildWriterPrompt({input}));
 assert.match(prompt,/Evolve Time Aligned Array/);
 assert.match(prompt,/keeping the visual design consistent/);
});
test('only three supported subwoofer identities, even with deployment labels',()=>{
 for(const name of ['SUB 1','SUB Z','SUB CI4-5 MKII','SUB 4-12 MAX','SUB 3-12 INFRA']) assert.deepEqual(sheetContext(data(name)),{});
 const g=sheetContext(data('SUB2-12 × 2 (front), SUB 3-12 × 2 (rear), SUB 4-12 INFRA, SUB4-12')).product_sheet_guidance;
 assert.deepEqual(g.models.map(m=>m.model),['SUB2-12','SUB3-12','SUB4-12']);
 assert.deepEqual(g.models.map(m=>m.page),[9,10,11]);
});
for (const n of [2,3,4]) test('subwoofer guidance both writers '+n,()=>{
 const versions=[JSON.parse(JSON.stringify(option('a')).replaceAll('SUB4-12','SUB'+n+'-12'))];
 const pack=buildProposalEvidence({versions,generatedAt:EVIDENCE_AT});
 for(const build of [buildWriterInput,buildDesignIntentWriterInput]){
  const input=build({pack});
  assert.deepEqual(input.product_sheet_guidance.models.filter(m=>m.model.startsWith('SUB')).map(m=>m.page),[n+7]);
  assert.match(JSON.stringify(buildWriterPrompt({input})),/Distinguish drivers from cabinets/);
 }
});
for(const build of [buildWriterInput,buildDesignIntentWriterInput]) test('approved V12 correction in '+build.name,()=>{
 const versions=[JSON.parse(JSON.stringify(option('a')).replaceAll('Q8-5','EVOLVE 6-3'))];
 const pack=buildProposalEvidence({versions,generatedAt:EVIDENCE_AT});
 const input=build({pack});
 const row=input.product_sheet_guidance.specifications.find(m=>m.model==='Evolve 6-3');
 assert.equal(row.source,'Specs Evolve Series!V');
 assert.deepEqual([row.sensitivity1W,row.continuous1m,row.peakCF6_1m],[100,118,124]);
 const prompt=JSON.stringify(buildWriterPrompt({input}));
 assert.match(prompt,/Six 3-inch drive units and three 1.5-inch tweeters/);
 assert.doesNotMatch(prompt,/3” woofer \(x 2\) HF 1.5” \(x 3\)/);
});
