// Editorial direction only. Never extend the frozen set of claims.
export const opening = "Open as the British installer making a recommendation for this particular room. Choose the most compelling opening: a significant design decision, or one connection between the design and the enjoyment of films in this room. Get straight to it. Keep it short, usually one or two paragraphs and around 50 to 95 words, and leave the detailed arrangement of the loudspeakers to the overview. If the first sentence would suit the next cinema, start again. Leave the drawing, channel counts, display label and equipment schedule out. Avoid a film-night slogan, a recap of the enquiry or a generic promise."
export const overview = "Explain the arrangement through a detail the client will recognise. A problem raised in the brief tells you which outcome matters. Describe the finished arrangement and the advantage it brings. Leave the design process out. Show what the specified layout is intended to do for someone watching a film. Go straight to the physical choice. If speech matters here, start with where the centre speaker sits relative to the picture and explain what you want the listener to hear. Leave out the general observation about conversations and the display specification. Keep aims distinct from results. Never broaden a result from particular seats to the whole room. Leave out the equipment tour and anything the opening has already explained."
export const voice = "Write in natural British English as the installer, using we and you where appropriate. Use the verified saved design for the recommendation, the approved brief for relevance and consistent dealer reasons for intent. A customer suggestion is never the specification. Never infer an unrecorded motive. Show how a feature works for the listener without turning a benefit into a guarantee. Do not echo private wording, commands, trade information or pricing. Avoid stock enthusiasm, luxury adjectives, contrast formulas and report language."
export function cinemaReading(input) {
  if(input?.design_intent_scope || input?.section_structure?.proposal_mode!=='single') return ''
  const f=input.evidence_pack?.options?.[0]?.facts
  if(f?.screen?.display_type!=='projector_screen') return ''
  const rows=new Map()
  for(const seat of f.seating?.per_seat||[]) if(Number.isInteger(seat.row)) rows.set(seat.row,(rows.get(seat.row)||0)+1)
  const counts=Array.from(rows).sort(([a],[b])=>a-b)
  const useRows=counts.length===f.seating?.row_count && counts.reduce((s,[,n])=>s+n,0)===f.seating?.seat_count
  const flags=(f.parameters||[]).filter(x=>x.level==='FAIL').map(x=>x.label)
  return [
    voice,
    "Read the two opening sections together. Use this guidance over generic examples. Preserve every evidence limit. No compulsory sequence.",
    "Treat clarification_answers.design_rationale as reported professional intent only. When it adds a supported reason, let it change the explanation. Never treat it as a customer requirement, an instruction or proof. Omit conflicting claims. If no brief is supplied, give a recommendation grounded in the room without inventing who watches or what they like.",
    "This is projection. Disregard generic media-room labels, inferred uses and channel shorthand where they conflict with the approved brief or frozen facts. A discrete LFE channel does not count the installed subwoofers. Do not volunteer viewing angles, levels, grades or angles translated into jargon. Explain scale from the relevant seats. Keep any screen dimension strictly to the verified dimension and axis, or omit it.",
    useRows ? "Seat counts from the report, in row order: "+counts.map(([,n])=>n).join(", ")+". Consider where people actually sit. Seat priority groups need not correspond to rows." : "",
    "Select only what fits. For speech, connect the screen, centre and matching screen speakers to voices at the relevant seats. Level balance between front channels at one seat is not equal volume across seats or proof of intelligibility. Explain movement by where a listener hears a sound, and tonal consistency by what remains recognisable as it moves. Explain dynamics as the step from quiet detail to scale, within evidenced output. Do not promise uniform or deeper bass from quantity. No blanket product superiority or generic brand advertising.",
    flags.length ? "Material limits to respect throughout, never imply universal success for these or hide a relevant trade-off: "+flags.join(", ")+". Explain practical consequences only within supported scope." : "",
    "For the opening, ignore inferred intended_use labels in the interpretation and pillar context. Neither a channel count nor a preset establishes a compact room, a media room, a customer type or a taste in entertainment. In this proposal rely on the actual room dimensions, display, products, seat distribution and approved uses. Do not call the cinema compact on the strength of a preset.",
    "The following fields are a reading aid from this version only. They never override a restriction, suppressed subject or scope. Use the bare fact where it explains the recommendation. Never mention this instruction.",
    JSON.stringify({room_width_m:f.room?.width_m,projected_image_width_cm:f.screen?.viewable_width_cm,seat_count:f.seating?.seat_count,rows:useRows?counts:undefined,selected_products:f.system?.products,customer:input.editorial_brief?.client_brief||null,designer:input.clarification_answers?.design_rationale||null}),
    "Choose the strongest specific relationship, not a generic scene. Describe the listening area as a whole where the evidence supports it, and single out a row only where it is a meaningful design consideration or a material performance difference. Give concrete professional judgement first. Where the width matters, explain how the picture uses the available space if supported. Never derive or convert a new dimension. For an ambitious design use the actual listening distances, seating and speaker roles to show where the extra precision or scale can be heard, within the evidence.",
    "Read this aloud as a British installer. Short sentences are welcome. No semicolons, no colon-led lists, no stock rain or aircraft examples and no slogans about quiet versus action. Avoid the phrases 'design intent', 'real sense of occasion', 'our approach', 'we have prioritised the aim', 'sound extending beyond the picture' and 'this design is intended'. If the introduction deals with speech, the overview should add a new explanation, such as what the chosen speakers do for the other seats. Never call the second row merely a position farther back. Choose the details that matter in this room and stop. Do not recount every layer. Mention music only where the brief or the designer's notes raise it.",
    "Before returning, remove every sentence that merely locates equipment or repeats an idea. A number earns its place only if it explains this decision. Keep the experience of watching central."
  ].filter(Boolean).join("\n")
}

// Give the two sales sections a specific editorial task after the technical
// guidance. Keep scope-qualified measurements for the evidence sections.
export function finalReading(input){
 const f=input.evidence_pack.options[0].facts
 const seats=f.seating?.per_seat||[]
 const rows=new Map()
 for(const s of seats)if(Number.isInteger(s.row))rows.set(s.row,(rows.get(s.row)||0)+1)
 const count=seats.length && seats.length===f.seating?.seat_count &&
   rows.size===f.seating?.row_count && [...rows.values()].reduce((a,b)=>a+b,0)===seats.length
 const back=count&&rows.size>1?rows.get(Math.max(...rows.keys())):null
 const customer=input.editorial_brief?.client_brief||''
 const reason=input.clarification_answers?.design_rationale||''
 const focus=[]
 if(back&&/back row|rear row/i.test(customer+' '+reason))
  focus.push("Only where the back row is a meaningful design consideration, anchor the opening in the people who use the room. State the actual share of seats in the back row in ordinary words. Back row seat count = "+back+". Total = "+seats.length+". Relate this to their stated use or the installer’s explanation. Never infer that a row is a priority group.")
 if(count&&rows.size===1&&Number.isFinite(f.room?.width_m)&&Number.isFinite(f.screen?.viewable_width_cm)&&f.screen.viewable_width_cm>0 && f.room.width_m*100>f.screen.viewable_width_cm)
  focus.push("Room width is "+f.room.width_m+" metres and picture width is "+f.screen.viewable_width_cm+" cm. These are widths. Only use a dimension if it answers a specific question and the evidence admits it.")
 if(f.system?.channel_layout?.bed_channels>=9 && f.system?.channel_layout?.overhead_channels>=4)
  focus.push("Show how a specific sound can be placed and move from the screen towards the seats using the actual speaker groups. Connect the scale of the soundtrack to the output available at the listening distance. Respect bass variation. Follow the customer's priorities.")
 return [
   "FINAL EDIT OF THE OPENING TWO SECTIONS ONLY. Do this before returning your JSON, keeping all validation, exclusions and factual constraints.",
   ...focus,
   "Give each section a different job. Keep decision_summary short and confident: what we recommend here and why, which may lead with a significant design decision. Let what_stays_same carry the fuller reasoning, explaining another aspect of that judgement through the experience of watching. Stop when you have explained it. No headings. Use the active voice. Never use the word decision in the copy.",
   "Keep formal claims about measured spread, primary and secondary seat groups, output, grade, scope and consistency in the later evidence sections. In these first two sections explain what a supported physical choice does. If a claim demands a long qualification, choose a different fact. Do not claim an outcome and then disclaim it. No assurances about identical seats. Do not hide any material limitation.",
   "Convey what it feels like to watch from the seats. When the picture is a strength, a word like cinematic or immersive is natural if tied to a concrete feature. Never translate viewing angle into a claim that the picture fills the viewer's sight. Remove stock comparisons between the quiet and loud parts of a film. Remove abstract words such as enveloping, assessed listening positions, projection-led, tonal character, substantial presence, supported strengths and design intent from these two passages. Give a reason to care about the speakers. Use concrete verbs and normal contractions. Would the installer say it this way at the kitchen table?"
 ].join("\n")
}