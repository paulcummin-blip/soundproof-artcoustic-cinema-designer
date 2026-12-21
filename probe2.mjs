import {ADI_SELECTION_FIXTURES,proposalInputFor} from './test/fixtures/adiSelectionFixtures.mjs';
import {buildProjectRelevance} from './base44/shared/adiLanguage/projectRelevance.js';
import {ADI_KNOWLEDGE_RECORDS} from './base44/shared/adiLanguage/adiKnowledge.js';
const f=ADI_SELECTION_FIXTURES.find(x=>x.id==='A');
const input=proposalInputFor(f);
const r=buildProjectRelevance(input);
const sections=input.section_requirements.map(e=>e.section);
console.log('sections',sections);
console.log('signals',Object.entries(r.signals).filter(([,v])=>v).map(([k])=>k).join(','));
const wanted=new Set(sections);
for(const rec of ADI_KNOWLEDGE_RECORDS){
  const sm=rec.sections.filter(id=>wanted.has(id)).length;
  const sig=(rec.signals||[]).reduce((t,id)=>r.signals[id]===true?t+1:t,0);
  if(sm||sig) console.log(rec.id,'sec',sm,'sig',sig,'score',sm*10+sig*45);
}
