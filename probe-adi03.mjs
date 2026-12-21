import {ADI_SELECTION_FIXTURES,proposalInputFor,designIntentInputFor} from './test/fixtures/adiSelectionFixtures.mjs';
import {buildAdiLanguageBlock} from './base44/shared/adiLanguage/index.js';
import {buildWriterPrompt} from './base44/shared/proposalWriter/writerPromptBuilder.js';
for(const f of ADI_SELECTION_FIXTURES){
  for(const [k,make] of [['P',proposalInputFor],['D',designIntentInputFor]]){
    const input=make(f);
    const {selection:s}=buildAdiLanguageBlock({input});
    const p=buildWriterPrompt({input});
    console.log(`${f.id}${k} kb=[${s.knowledge_ids.join(',')}] kchars=${s.knowledge_characters} subj=${s.subject_characters} block=${s.characters} prompt=${p.length}`);
  }
}
