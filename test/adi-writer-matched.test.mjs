import test from 'node:test';
import assert from 'node:assert/strict';
import {MODEL_TRIAL} from '../base44/shared/adiWriter/writerEvaluationCatalogue.js';
import {runEvaluationCandidate} from '../base44/shared/adiWriter/writerEvaluationRunner.js';
import {COMPARISON_FIXTURES} from '../base44/shared/adiWriter/comparisonFixtures.js';
import {newRound,recordCandidate} from '../base44/shared/adiWriter/evaluationRound.js';
import {blindRound} from '../base44/shared/adiWriter/blindAcceptance.js';
test('identical brief, preserved rejected sections, private raw response and no editorial substitution',async()=>{
const fixture=COMPARISON_FIXTURES[0],prompts=new Set();
assert.equal(MODEL_TRIAL.length,6);
for(const c of MODEL_TRIAL){
 assert.equal(c.editorial,false);
 if(!c.model)continue;
 const raw=JSON.stringify({sections:[{section:'dynamic_range',text:'Unverified test copy',claim_ids:[]}]});
 let round=newRound({fixture,candidateIds:[c.id],roundId:'test'});
 const record=await runEvaluationCandidate({fixture,candidateId:c.id,providers:{gateway:({prompt})=>{prompts.add(prompt);return raw}},onResponse:async answer=>{round.results['Version 1'].raw_response=answer}});
 assert.equal(record.valid,false);
 round=recordCandidate(round,'Version 1',record);
 assert.equal(round.results['Version 1'].raw_response,raw);
 assert.equal(round.results['Version 1'].validated_draft,null);
 const blind=blindRound(round);
 assert.equal(blind[0].sections.filter(s=>s.present).length,1);
 assert.ok(!JSON.stringify(blind).includes('raw_response'));
}
assert.equal(prompts.size,1);
const [prompt]=prompts;
assert.match(prompt,/75 to 110 words/);
assert.match(prompt,/Never infer a viewing angle from loudspeaker spacing/);
assert.match(prompt,/Screen width alone says nothing about locating voices/);
assert.match(prompt,/required designer reasons and material disclosures/);
});

test('Osprey P5 is surround spacing, never an image angle or a required screen warning',()=>{
 const fixture=COMPARISON_FIXTURES[0];
 const p5=fixture.pack.options[0].facts.parameters.find(p=>p.key==='P5');
 assert.equal(p5.value,98);
 assert.match(p5.label,/adjacent surround loudspeakers/);
 assert.doesNotMatch(JSON.stringify(fixture),/98° horizontal viewing|wider than the recommended range|claim_osprey_outer_seats/);
 assert.match(fixture.designContext.design_interpretation.view.material_disclosures.join(' '),/survey/);
 assert.equal(fixture.designContext.design_interpretation.view.material_disclosures.length,1);
});
