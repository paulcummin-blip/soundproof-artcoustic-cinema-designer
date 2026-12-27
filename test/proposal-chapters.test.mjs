import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildProposalEvidence } from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildWriterPrompt } from '../base44/shared/proposalWriter/writerPromptBuilder.js';
import { composeWriterSectionBodies, writerDraftsFromProposalSectionBody } from '../base44/shared/proposalWriter/writerSectionMapping.js';
import { EVIDENCE_AT, twoOptions } from './fixtures/proposalEvidenceFixtures.mjs';
import { selectProposalSuccesses } from '../src/components/proposal/keyPerformanceHighlightsAuthority.js';
import { resolveSectionTitle } from '../src/components/proposal/proposalSections.js';
import { resolveSectionTitle as backend } from '../base44/shared/systemDesignSummarySections.js';

test('single designs use the new narrative across the actual outgoing prompt',()=>{
  for(const version of twoOptions()){
    const pack=buildProposalEvidence({versions:[version],generatedAt:EVIDENCE_AT});
    const input=buildWriterInput({pack});
    const labels=input.section_structure.labels;
    assert.deepEqual([labels.decision_summary,labels.what_stays_same,labels.what_changes,labels.overall_design],['Designed for Your Room','The Picture','The Sound','The Result']);
    const prompt=buildWriterPrompt({input});
    assert.match(prompt,/90–150 words/);
    assert.match(prompt,/draw a conclusion about performance/);
    assert.doesNotMatch(prompt,/never repeat a benefit another section has already made/i);
    assert.doesNotMatch(prompt,/In one brief paragraph|A short paragraph is enough|experience-led closing without figures|Highlights and Overall Design contain no measurements/);
  }
});
test('comparison sections keep their decision structure',()=>{
  const pack=buildProposalEvidence({versions:twoOptions(),generatedAt:EVIDENCE_AT});
  const input=buildWriterInput({pack});
  assert.equal(input.section_structure.labels.what_changes, 'What Changes');
  assert.equal(input.section_structure.labels.what_stays_same, 'What Stays the Same');
  assert.doesNotMatch(buildWriterPrompt({input}),/Single design chapter roles/);
});
test('earlier and current drafts map back without losing any chapter',()=>{
  const sections=['decision_summary','what_stays_same','what_changes'].map((section,i)=>({section,text:'Section '+i}));
  const body=composeWriterSectionBodies({mode:'single',output:{sections}}).bodies[0].html;
  assert.match(body,/Designed for Your Room.*The Picture.*The Sound/);
  const previous=body.replace('Designed for Your Room','Design Summary').replace('The Picture','Design Overview').replace('The Sound','Why This Specification');
  for(const html of [body,previous])assert.deepEqual(writerDraftsFromProposalSectionBody({sectionType:'system_design_summary',mode:'single',body:html}),Object.fromEntries(sections.map(s=>[s.section,s.text])));
});
test('preview and backend agree on the chapter titles and keep dealer titles',()=>{
  for (const resolve of [resolveSectionTitle,backend]) {
    assert.equal(resolve('overall_design','Overall Design','system_summary'),'The Result');
    assert.equal(resolve('overall_design','Our cinema','system_summary'),'Our cinema');
    assert.equal(resolve('system_design_summary','System Design Summary','system_summary'),'Designed for Your Room');
    assert.equal(resolve('system_design_summary','System Design Summary','comparison'),'System Options Summary');
  }
});
test('present the chosen successes numerically with no ineligible filler',()=>{
  const rp22={target_level:'L2',parameter_headlines:[20,16,18,19,14,12,13,5,4,2,1].map(id=>({parameter_id:id,level:id===13?'L1':[5,18,12,14].includes(id)?'L2':'L4',formatted_value:'1'}))};
  const result=selectProposalSuccesses({rp22});
  assert.deepEqual(result.map(r=>r.id),[1,2,4,5,12,14,16,18,19,20]);
  assert.equal(result.find(r=>r.id===16).category,'Timbre Matching');
  const extra=selectProposalSuccesses({rp22:{...rp22,parameter_headlines:[...rp22.parameter_headlines,{parameter_id:9,level:'L4',formatted_value:'45°'}]}});
  assert.equal(extra.length,10);assert.deepEqual(extra.map(x=>x.id),extra.map(x=>x.id).sort((a,b)=>a-b));
});
