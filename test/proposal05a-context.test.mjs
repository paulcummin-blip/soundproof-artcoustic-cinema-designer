import test from 'node:test'
import assert from 'node:assert/strict'
import {cinemaReading} from '../base44/shared/proposalWriter/cinemaEditorial.js'
import {buildClarificationAnswers} from '../base44/shared/proposalClarification/clarificationAnswers.js'
import {requestPassage,checkPassage} from '../base44/shared/proposalEdit/passageReview.js'
import {writingBrief,makeBrief} from '../base44/shared/clientBrief.js'
const facts={screen:{display_type:'projector_screen'},seating:{row_count:2,seat_count:3,per_seat:[{row:1},{row:2},{row:2}]},parameters:[{level:'FAIL',label:'Bass extension'}]}
const input={section_structure:{proposal_mode:'single'},evidence_pack:{options:[{facts}]}}
test('Cinematic direction is separate from Design Intent, TV and comparisons',()=>{
 assert.equal(cinemaReading({...input,design_intent_scope:true}),'')
 assert.equal(cinemaReading({...input,section_structure:{proposal_mode:'comparison'}}),'')
 assert.equal(cinemaReading({...input,evidence_pack:{options:[{facts:{screen:{display_type:'tv'}}}]}}),'')
})
test('Counts and limitations reflect the frozen pack without mutations',()=>{
 const before=JSON.stringify(input),p=cinemaReading(input)
 assert.match(p,/1, 2/);assert.match(p,/Bass extension/);assert.equal(before,JSON.stringify(input))
 const partial=JSON.parse(before);partial.evidence_pack.options[0].facts.seating.seat_count=7
 assert.doesNotMatch(cinemaReading(partial),/Seat counts/)
})
test('Voluntary intent travels separately from brief and private notes',()=>{
 const proposal={metadata:{design_rationale:'Keep sightlines clear.'},dealer_notes:'confidential'}
 const brief=makeBrief({uses:'Drama'})
 const intent=buildClarificationAnswers({proposal}).design_rationale
 assert.equal(intent,proposal.metadata.design_rationale)
 const p=requestPassage('personal','Original',writingBrief(brief,{}),[facts],intent).prompt
 assert.match(p,/Keep sightlines clear/);assert.match(p,/Drama/);assert.doesNotMatch(p,/confidential/)
 assert.equal(writingBrief(brief,{without_brief:true}),'')
})
test('Empty, private and oversized notes cannot enter a rewrite',()=>{
 for(const s of ['','Trade cost is private','£1250','x'.repeat(1501)])assert.doesNotMatch(requestPassage('rewrite','Original','',[facts],s).prompt,/designer_intent":/)
 assert.ok(checkPassage('Seven seats','Eight seats'))
})
test('Updated or removed design notes are read from the current request only',()=>{
 for(const text of ['One aim','A second aim',''])assert.equal(buildClarificationAnswers({proposal:{metadata:{design_rationale:text}}}).design_rationale||'',text)
})
import {finalReading} from '../base44/shared/proposalWriter/cinemaEditorial.js'
test('focus uses verified row counts, never a conflicting number typed in a note',()=>{
 const x={...input,clarification_answers:{design_rationale:'Five in the back row'}}
 assert.match(finalReading(x),/Back row seat count = 2. Total = 3/)
 assert.doesNotMatch(finalReading(x),/Five/)
 assert.doesNotMatch(finalReading(input),/Back row seat count/)
})
test('do not suggest a physical comparison when widths are inconsistent',()=>{
 const f=structuredClone(input)
 Object.assign(f.evidence_pack.options[0].facts,{seating:{row_count:1,seat_count:1,per_seat:[{row:1}]},room:{width_m:3.6},screen:{viewable_width_cm:380}})
 assert.doesNotMatch(finalReading(f),/clear picture width/)
 f.evidence_pack.options[0].facts.screen.viewable_width_cm=304.8
 assert.match(finalReading(f),/304.8 cm/)
})
