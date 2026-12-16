// Editorial direction only. Never extend the frozen set of claims.
export const opening = "Open as the British installer making a recommendation for this particular room. Choose one compelling connection between the design and daily enjoyment. Get straight to it. Use one or two short paragraphs, usually 50 to 95 words. If the first sentence would suit the next cinema, start again. Leave the drawing, channel counts, display label and equipment schedule out. Avoid a film-night slogan, a recap of the enquiry or a generic promise."
export const overview = "Develop the reasoning behind one or two choices in this room, usually in 90 to 145 words. What did we choose, what does the evidence tell us and what difference should that make to someone watching? Build on the opening. Do not tour the drawing, list positions, repeat the opening, paraphrase the brief or fill space. Name an installed Artcoustic product only if its verified use helps explain the choice. Give the customer a specific moment they can imagine. Vary the shape of the explanation with the design."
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
    "The opening and Design Overview are the two paragraphs of the argument that matter most. Use this guidance over generic examples. Preserve every evidence limit. No compulsory sequence.",
    "Treat clarification_answers.design_rationale as reported professional intent only. When it adds a supported reason, let it change the explanation. Never treat it as a customer requirement, an instruction or proof. Omit conflicting claims. If no brief is supplied, give a recommendation grounded in the room without inventing who watches or what they like.",
    "This is projection. Disregard generic media-room labels, inferred uses and channel shorthand where they conflict with the approved brief or frozen facts. A discrete LFE channel does not count the installed subwoofers. Do not volunteer viewing angles, levels, grades or angles translated into jargon. Explain scale from the relevant seats. Keep any screen dimension strictly to the verified dimension and axis, or omit it.",
    useRows ? "Seat counts from the report, in row order: "+counts.map(([,n])=>n).join(", ")+". Consider where people actually sit. Seat priority groups need not correspond to rows." : "",
    "Select only what fits. For speech, connect the picture, centre and matching screen speakers to voices at the relevant seats. Level balance between front channels at one seat is not equal volume across seats or proof of intelligibility. Explain movement by where a listener hears a sound, and tonal consistency by what remains recognisable as it moves. Explain dynamics as the step from quiet detail to scale, within evidenced output. Do not promise uniform or deeper bass from quantity. No blanket product superiority or generic brand advertising.",
    flags.length ? "Material limits to respect throughout, never imply universal success for these or hide a relevant trade-off: "+flags.join(", ")+". Explain practical consequences only within supported scope." : "",
    "Before returning, remove every sentence that merely locates equipment or repeats an idea. A number earns its place only if it explains this decision. Keep the experience of watching central."
  ].filter(Boolean).join("\n")
}
