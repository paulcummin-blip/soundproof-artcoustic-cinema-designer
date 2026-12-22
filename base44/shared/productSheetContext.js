import { PRODUCT_CATALOGUE } from './proposalProductCatalogue.js';

// Artcoustic, The Art of Sound Reproduction (info.pdf), pp. 1-5.
// Design context only. Shared by both writers, independent of lesson ranking.
const rangeModels = new Map(PRODUCT_CATALOGUE.filter(p => ['evolve','spitfire'].includes(p.family))
  .map(p => [p.label.toUpperCase(),p]));
const selection = 'Explain the model choice from the required sound level at the listening distance for its channel role. Sensitivity describes output for a given drive under comparable conditions. Available SPL is a separate limit. Use the published in-room assessment to establish whether the target is met. Preserve shortfalls and seat scope. Never convert a catalogue peak into a seat result or infer a grade from sensitivity. Where recorded, explain how mounting affects placement and aiming. Do not claim universal superiority for flush or on-wall mounting. Do not invent installer intent, alternative comparisons or guarantees.';
const arrayNote = 'Only for the listed arrays, driver orientation can shape directivity. Require project evidence for coverage or mounting benefits. Never infer uniform sound, reduced distortion or a fixed distance loss.';

// Artcoustic product sheets supplied 22 December 2026, page 1.
// Background for editorial selection only. No engineering inputs or new claims.
const sheets = new Map();
function add(name, file, context) {
  sheets.set(name, {source:file+'.pdf',context});
}
// Owner's manual specification pages. Sensitivity at 1 W, continuous and
// standard peak at 1 m. Keep ratings out of prose and engineering calculations.
// Pages 11/14 conflict on driver diameter (5.25 vs 5.5). Omit until confirmed.
export const qReference = Object.freeze({
  'Q4-3': {page:5, sensitivity:98, continuous:114, peak:120, vertical:45},
  'Q6-3': {page:8, sensitivity:100, continuous:118, peak:124, vertical:45},
  'Q4-5': {page:11, sensitivity:99, continuous:122, peak:128, vertical:40},
  'Q8-5': {page:14, sensitivity:103, continuous:128, peak:134, vertical:35}
});
for (const [model,spec] of Object.entries(qReference)) {
  const design=model.endsWith('-3')
    ? (model==='Q4-3'?'Four':'Six')+' three-inch low/mid drivers in a fixed quasi line array designed for use with separate bass reproduction.'
    : (model==='Q4-5'?'Four':'Eight')+' low/mid drivers in a fixed quasi line array with extended low-frequency operation. Never infer the crossover or omit specified bass management.';
  add(model,'Artcoustic_Spitfire-Q-Series_Owners_Manual',design+' Wide horizontal and controlled vertical dispersion. One-metre ratings are reference data only. Do not infer the seated response, quote filtered peaks or promise dialogue clarity.');
  sheets.get(model).page=spec.page;
}
for (const size of ['1-1','2-1','3-1','4-2','6-3','8-4']) {
  const name='EVOLVE '+size;
  add(name,'SL '+name, ['1-1','2-1'].includes(size)
    ? 'Assess output for the actual listening distance even in a compact room.'
    : 'Several models share this cabinet size while offering different sensitivities and output capabilities. Explain why the specified performance matters in this room.');
}
add('ARCHITECT 2-1','SL ARCHITECT 2-1','Recessed wall or ceiling installation. Use the scheduled role and recorded mounting position.');
for (const [size,width] of Object.entries({S:1094,M:1227,L:1449,XL:1672,XXL:1904,XXXL:2180})) {
  const name='MULTI SOUNDBAR '+size+' '+width;
  add(name,'SL '+name,'Single-channel and LCR wiring have different ratings. Only discuss the documented configuration. Never infer wiring from the width.');
}
for(const n of [2,3]) add('SUB'+n+'-12','SUB '+n+'-12 SUBWOOFER',
  (n===2?'Single long-throw driver':'Twin long-throw drivers')+' in a bandpass enclosure. The front chamber acts as an acoustic low-pass filter. Where relevant, explain how separate bass reproduction lets bass placement be considered independently of dialogue localisation. Use only the published room predictions for extension, output and consistency. Never infer spare output.');
add('ABFUSER','ABFUSER','Acoustic treatment with absorption and diffusion. Only explain the recorded treatment plan. Never infer a measured improvement.');

export function sheetContext(pack) {
  if (pack?.options?.length!==1) return {};
  const rows=pack.options[0]?.facts?.system?.products;
  if(!Array.isArray(rows)) return {};
  const found=new Map();
  const selected=new Set();
  for(const row of rows) {
    for(const item of String(row?.value||'').toUpperCase().split(/[,/+·]/)) {
      const key=item.trim().replace(/\s+/g,' ').replace(/^(?:ARTCOUSTIC )?(?:SL )?/,'')
        .replace(/\s*[×X]\s*\d+$/,'').replace(/^SUB ?([23]-12)(?: SUBWOOFER)?$/,'SUB$1');
      const product=rangeModels.get(key.replace(/^(?:SPITFIRE )?Q ?(?=\d)/,'Q'));
      if(product) selected.add(product);
      if(product && qReference[product.label]) found.set(product.label,{model:product.label,...sheets.get(product.label)});
      if(sheets.has(key)) found.set(key,{model:key,...sheets.get(key)});
    }
  }
  const arrays=[...selected].filter(p=>p.array).map(p=>p.label);
  return found.size || selected.size ? {product_sheet_guidance:{
    ...(selected.size ? {selection, applies_to:[...selected].map(p=>p.label)} : {}),
    ...(arrays.length ? {arrays, arrayNote} : {}),
    rule:'Internal reading only. Choose a relevant design reason supported by the brief and allowed claims. Never quote file names or introduce figures, reasons or results from these notes.',
    models:[...found.values()]
  }} : {};
}
