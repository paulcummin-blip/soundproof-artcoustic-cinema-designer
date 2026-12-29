import {parseWriterOutput,validateWriterOutput} from './writerOutputValidator.js';
import {buildWriterProviderRequest} from './writerPromptBuilder.js';
import {proposalSentences} from './writerSalesPolishRules.js';

const editorial = v => v.code === 'design_stage_commentary' &&
  ['design_stage_commentary:design_shortfall','design_stage_commentary:sales_shortfall'].includes(v.detail);

// The full draft and the authority behind it stay local. A repair can only
// supply prose, never change the option, evidence, sections or citations.
function locate(raw, validation, permitted=editorial) {
  const failures=validation?.violations;
  if(validation?.valid!==false || !failures?.length || !failures.every(permitted)) return null;
  const draft=typeof raw==='string'?parseWriterOutput(raw).output:raw;
  if(!Array.isArray(draft?.sections))return null;
  const hits=new Map();
  for(const v of failures){
    const rows=draft.sections.filter(s=>s.section===v.section);
    if(rows.length!==1 || !v.sentence || typeof rows[0].text!=='string')return null;
    const row=rows[0];
    const sentences=proposalSentences(row.text);
    if(sentences.filter(s=>s===v.sentence).length!==1)return null;
    if(!hits.has(row))hits.set(row,new Set());
    hits.get(row).add(v.sentence);
  }
  return {draft,hits};
}
function substitute({draft,hits},replacements){
  return {...draft,sections:draft.sections.map(row=>hits.has(row)
    ? {...row,text:replacements.get(row)} : row)};
}

// This is an equivalent technical statement, never a deletion. Keep the
// original group, target, value and seat. Decline ambiguous comparisons.
const assessmentScope = v => v.code==='scope_mismatch' &&
  v.detail==='p19_is_assessed_at_the_reference_seating_position_not_across_the_seats';
export function neutralTechnicalCopy(raw,validation,input) {
  const plan=locate(raw,validation,v=>editorial(v)||assessmentScope(v));
  if(!plan)return null;
  const edits=new Map();
  for(const [row,targets] of plan.hits){
    let text=row.text;
    for(const sentence of targets){
      // Fix only a statement of where the assessment occurs. Never move a
      // result or a performance claim from a group to the reference seat.
      if(validation.violations.some(v=>assessmentScope(v)&&v.section===row.section&&v.sentence===sentence)){
        if(!input?.design_intent_scope || !input.allowed_claims?.some(c=>c.area==='p19' &&
          c.prediction_status==='published' && Array.isArray(row.claim_ids) && row.claim_ids.includes(c.claim_id)))return null;
        const scope=/^((?:The )?(?:P19 bass response|Bass response|P19) is assessed) (?:across|at|for) (?:all|the primary|the secondary|the) seats\.$/i;
        if(!scope.test(sentence))return null;
        text=text.replace(sentence,()=>sentence.replace(scope,'$1 at the reference seating position.'));
        continue;
      }
      if(!/\b(?:speakers?|surrounds?|channels?|subwoofers?|output|system)\b/i.test(sentence))return null;
      if(/\b(?:not|never|would|could|may|might|can|will|should|won['’]t|don['’]t|doesn['’]t|if|unless|no)\b/i.test(sentence))return null;
      const next=sentence.replace(/\b(fall|falls) short of (?=(?:(?:the|their|its|a) )?(?:\w+ ){0,5}(?:output|level|target|requirement|peak)\b)/i,
        (_,verb)=>verb.toLowerCase()==='falls'?'does not reach ':'do not reach ');
      if(next===sentence)return null;
      text=text.replace(sentence,()=>next);
    }
    edits.set(row,text);
  }
  return substitute(plan,edits);
}

// Do not detach a qualification from a promise, leave a dangling reference,
// or delete a comparison, condition or requested figure.
function omit(row,targets){
  const parts=proposalSentences(row.text);
  const left=parts.filter(s=>!targets.has(s));
  if(!left.length || left.join(' ').split(/\s+/).length<6)return null;
  for(const s of targets){
    const next=parts[parts.indexOf(s)+1]||'';
    if(!s.endsWith('.') || /[0-9%£°±]|\b(?:but|however|if|unless|except|although|subject to|despite|only|option|version|whereas|while|instead|yet|that|these|this|they|it)\b/i.test(s) ||
       /^(?:this|these|those|that|it|they|so|however|instead|but|which|as a result|even so)\b/i.test(next))return null;
  }
  if(left.some(s=>/\b(?:all|every|whole|throughout|across the room|without strain|reference level|headroom|any seat|full peaks|entire|unlimited|no matter)\b/i.test(s)))return null;
  // Keep the writer's paragraph breaks between surviving sentences.
  let text=row.text;
  for(const s of targets){
    const offset=text.indexOf(s);
    if(offset<0||offset!==text.lastIndexOf(s))return null;
    const before=text.slice(0,offset),after=text.slice(offset+s.length);
    const separator=/\n/.test(before.match(/\s*$/)[0]+after.match(/^\s*/)[0])?'\n\n':' ';
    text=(before.trimEnd()+separator+after.trimStart()).trim();
  }
  return text;
}

function positiveAim(input,row) {
  if(row.section!=='dynamic_range'||input.section_structure?.proposal_mode!=='single')return null;
  const bass=input.allowed_claims?.find(c=>row.claim_ids.includes(c.claim_id) &&
    c.area==='p14' && ['L2','L3','L4'].includes(c.level) && c.prediction_status==='published' &&
    ['supporting_result','strength'].includes(c.kind) && !/\b(?:fail|failed|shortfall|unverified)\b/i.test(c.statement||''));
  if(!bass)return null;
  return 'The subwoofer design aims to give the lowest notes of a film score a physical presence as the music builds.';
}

export async function repairSalesCopy({input,raw,validation,startedAt,invokeLLM,model}){
  const plan=locate(raw,validation);
  if(!plan||input.design_intent_scope)return null;
  const {hits}=plan;
  const audit={attempted:true,reason:'sales_passage',eligible_rule_ids:['design_stage_commentary'],
    initial_output:raw,initial_validation:validation,succeeded:false,correction_provider_error:null};
  function check(edits,method){
    if([...hits.keys()].some(row=>!edits.get(row)))return null;
    const output=substitute(plan,edits);
    const checked=validateWriterOutput({input,output});
    return {...audit,method,correction_output:output,correction_validation:checked,succeeded:checked.valid===true};
  }
  const edits=new Map();
  for(const [row,bad] of hits)edits.set(row,omit(row,bad));
  const clean=check(edits,'omit');
  if(clean?.succeeded)return clean;

  // Ask for just the affected passages, once. No free-form rejected text
  // or diagnostic data is passed back. Discard any unrelated fields.
  const left=210000-(Date.now()-startedAt);
  let tried=null;
  if(left>=20000){
    try{
      const req=buildWriterProviderRequest({input,model,transportProfile:invokeLLM.identity?.transport_profile});
      const wanted=[...hits.keys()].filter(row=>!edits.get(row)).map(row=>({section:row.section,claim_ids:row.claim_ids}));
      const prompt=[req.prompt.split('=== WHAT TO RETURN ===')[0],
        'SALES PASSAGE ONLY. Return the following sections only, each once, as changes with section and text. Use only the listed citations for each section. Do not return a document or change any citations. Choose one supported design decision or listening aim. Omit any weak result and any claim that would need it as a qualification. No new facts, numbers, comparisons, promises, grades or speaker capabilities.',
        JSON.stringify(wanted)].join('\n');
      const schema={type:'object',properties:{changes:{type:'array',items:{type:'object',properties:{
        section:{type:'string'},text:{type:'string'}},required:['section','text']}}},required:['changes']};
      const reply=await invokeLLM({prompt,model:req.model,...(req.transport_profile?{transport_profile:req.transport_profile + ":repair"}:{}),timeout_ms:Math.min(left,60000),response_json_schema:schema});
      const changes=(typeof reply==='string'?JSON.parse(reply):reply)?.changes;
      if(!Array.isArray(changes)||changes.length!==wanted.length)return audit;
      {
        const patch=new Map(edits);
        for(const row of hits.keys()){
          if(edits.get(row))continue;
          const entry=changes.find(c=>c?.section===row.section);
          if(typeof entry?.text!=='string'||Object.keys(entry).some(k=>!['text','section'].includes(k))||/\d/.test(entry.text))return audit;
          patch.set(row,entry.text.trim());
        }
        tried=check(patch,'rewrite');
        if(tried?.succeeded)return tried;
      }
    }catch{return {...audit,correction_provider_error:'Targeted rewrite unavailable'};}
  }
  for(const row of hits.keys())if(!edits.get(row))edits.set(row,positiveAim(input,row));
  // Never paper over a failed engineering check or a provider refusal.
  if(tried?.correction_validation?.violations?.some(v=>!editorial(v)))return tried;
  const fallback=check(edits,'verified_aim');
  return fallback?.succeeded?{...fallback,prior_validation:tried?.correction_validation}:tried||clean||audit;
}
