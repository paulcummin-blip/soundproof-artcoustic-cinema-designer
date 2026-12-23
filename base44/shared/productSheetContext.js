import { sourceWorkbook, writerSpec } from './adiWorkbookSpecs.js';
import { PRODUCT_CATALOGUE } from './proposalProductCatalogue.js';

// Artcoustic, The Art of Sound Reproduction (info.pdf), pp. 1-5.
// Design context only. Shared by both writers, independent of lesson ranking.
const rangeModels = new Map(PRODUCT_CATALOGUE.filter(p => ['evolve','spitfire'].includes(p.family) || p.key==='architect-4-2-mk2')
  .map(p => [p.label.toUpperCase(),p]));
// The name the documents print, where the catalogue label is written differently.
const printedNames={'architect-mikro':'MIKRO Ci','architect-4-2-mk2':'ARCHITECT 4-2 Mk II'};
const nameOf=product=>printedNames[product.key] || product.label;
const selection = 'Explain the model choice from the required sound level at the listening distance for its channel role. Sensitivity describes output for a given drive under comparable conditions. Available SPL is a separate limit. Use the published in-room assessment to establish whether the target is met. Preserve shortfalls and seat scope. Never convert a catalogue peak into a seat result or infer a grade from sensitivity. Where recorded, explain how mounting affects placement and aiming. Do not claim universal superiority for flush or on-wall mounting. Do not invent installer intent, alternative comparisons or guarantees.';
const arrayNote = 'Only for the listed arrays, driver orientation can shape directivity. Require project evidence for coverage or mounting benefits. Never infer uniform sound, reduced distortion or a fixed distance loss.';

// Artcoustic product sheets supplied 22 December 2026, page 1.
// Background for editorial selection only. No engineering inputs or new claims.
const sheets = new Map();
function add(name, file, context) {
  sheets.set(name, {source:file+'.pdf',context});
}
// Manuals supply technology only, never numeric specifications.
const qReference={'Q4-3':5,'Q6-3':8,'Q4-5':11,'Q8-5':14};
for(const [model,spec] of Object.entries(qReference)){
  const design='Fixed quasi line array. Never infer a crossover setting.';
  add(model,'Artcoustic_Spitfire-Q-Series_Owners_Manual',design+' Wide horizontal and controlled vertical dispersion. One-metre ratings are reference data only. Do not infer the seated response, quote filtered peaks or promise dialogue clarity.');
  sheets.get(model).page=spec;
}
const manualData=new Map([['evolve-1',9],['evolve-1-1',11],['evolve-2-1',12],['evolve-3-1',13],['evolve-4-2',14],['evolve-6-3',15],['evolve-8-4',16]]);
const ethos='Choose performance for the channel and listening distance while keeping the visual design consistent. Explain integration only where the brief supports it. Do not infer output from cabinet size, driver count or model number. Use Sound Proof results only. Do not quote manual ratings or infer installed depth.';
const etaa='For these EVOLVE arrays only, Evolve Time Aligned Array technology uses high-frequency driver placement to manage phase overlap and vertical dispersion. Explain aiming where recorded. Never promise reduced reflections, identical sound across rooms or a fixed distance advantage.';
for(const product of rangeModels.values()){
  const data=manualData.get(product.key);
  if(!data) continue;
  const key=product.label.toUpperCase();
  const context=data>=13
    ? 'Several models share the same enclosure dimensions with different output capabilities. Explain the required performance without implying a larger cabinet is needed.'
    : 'Consider output at the seats first, then the practical benefit of a compact enclosure if relevant.';
  const manual='Artcoustic_SL_Evolve_Series_Owners_Manual.pdf';
  sheets.set(key,{source:product.key==='evolve-1'?manual:'SL '+key+'.pdf',manual,page:data,context});
}
add('ARCHITECT 2-1','SL ARCHITECT 2-1','Recessed wall or ceiling installation. Use the scheduled role and recorded mounting position.');
// ADI-WRITER-03B.1. Shared by the two confirmed equivalents, each under its own name. The
// original ARCHITECT 4-2 receives none of it. Technology only: ratings stay in the workbook.
const angledOverhead='Overhead loudspeaker for immersive ceiling channels. Its drive units are set at an angle, so sound can be directed towards the listening area rather than straight down. It may be described as an angled driver array, a directional driver array or an angled directional driver array, with its drive units on an angled acoustic baffle. These terms are approved for this product even where other guidance limits array wording to listed models. Never call it a line array, quasi line array or time-aligned array, and never give it another model\'s array technology. Explain this once where it helps, not in every section. Controlled directivity, high sensitivity and output capability suit it to overhead channels. Relate coverage to the recorded mounting position and seating geometry. More precise localisation of overhead sound is a design aim, never a stated result. Say that coverage serves all the seating only where the published results establish it. Its shallow form can help architectural integration, but never say it fits a particular ceiling void unless the recorded installation confirms it. Choose only what is relevant to this design. Use this product name and never relate it to another model.';
// ADI-WRITER-03B.2. Manufacturer-confirmed angled directional driver arrays: Architect Series
// manual p. 5 and the workbook's Cloud description, cells I13-I16. Wording only. They are
// not among the catalogue's array models and inherit nothing written for those.
export const DIRECTIONAL_ARRAY_KEYS=new Set(['spitfire-cloud','architect-4-2-mk2']);
for(const key of ['SPITFIRE CLOUD','ARCHITECT 4-2 MKII']) {
  sheets.set(key,{source:'Artcoustic Architect Series owner\'s manual',context:angledOverhead});
}
for (const [size,width] of Object.entries({S:1094,M:1227,L:1449,XL:1672,XXL:1904,XXXL:2180})) {
  const name='MULTI SOUNDBAR '+size+' '+width;
  add(name,'SL '+name,'Single-channel and LCR wiring have different ratings. Only discuss the documented configuration. Never infer wiring from the width.');
}
// Subwoofer Series manual pp. 9–11, 32–35. INFRA describes the existing
// SUB4-12. No additional catalogue items, output curves or installation settings.
const subPages = new Map([['sub2-12',9],['sub3-12',10],['sub4-12',11]]);
const subManual='Artcoustic_Subwoofer-Series_Owners_Manual.pdf';
for(const product of PRODUCT_CATALOGUE){
  const page=subPages.get(product.key);
  if(!page || product.kind!=='subwoofer') continue;
  sheets.set(product.label,{source:page===11?subManual:'SUB '+product.label.slice(3)+' SUBWOOFER.pdf',
    manual:subManual,page,context:'Sixth-order bandpass design.'});
}
const bassDesign='Distinguish drivers from cabinets. The front chamber provides acoustic low-pass filtering. Where relevant explain why independent bass placement helps address room modes. Use only recorded positions. Multiple units alone do not guarantee consistency. Use P14 for assessed output, P18 for extension, P19 for the corrected reference response and P20 for seat consistency. Never translate one-metre, 30 Hz or peak ratings into seat output, spare headroom or EQ allowance.';
add('ABFUSER','ABFUSER','Acoustic treatment with absorption and diffusion. Only explain the recorded treatment plan. Never infer a measured improvement.');

export function sheetContext(pack) {
  if (pack?.options?.length!==1) return {};
  const rows=pack.options[0]?.facts?.system?.products;
  if(!Array.isArray(rows)) return {};
  const specs=new Map();
  const found=new Map();
  const selected=new Set();
  for(const row of rows) {
    for(const item of String(row?.value||'').toUpperCase().split(/[,/+·]/)) {
      // The schedule prints where a product stands after its quantity, and prints no
      // quantity for a single cabinet: 'SUB3-12 (front)', 'C4-1 × 2 centre cabinets (vertical)'.
      const key=item.trim().replace(/\s+/g,' ').replace(/ \((?:FRONT|REAR)\)$/,'').replace(/ CENTRE CABINETS(?: \((?:VERTICAL|HORIZONTAL)\))?$/,'').replace(/^(?:ARTCOUSTIC )?(?:SL )?/,'')
        .replace(/\s*[×X]\s*\d+$/,'').replace(/^SUB ?([234]-12)(?: SUBWOOFER)?$/,'SUB$1').replace(/^SUB ?4-12 INFRA(?: SUBWOOFER)?$/,'SUB4-12')
        // Printed as 'ARCHITECT 4-2 mk II'. The unsuffixed name is the original product.
        .replace(/^ARCHITECT 4[-.]2 MK ?(?:II|2)$/,'ARCHITECT 4-2 MKII');
      const product=rangeModels.get(key.replace(/^(?:SPITFIRE )?Q ?(?=\d)/,'Q'));
      if(product) selected.add(product);
      // The schedule prints 'MIKRO Ci' for the existing product keyed architect-mikro.
      const match=product || (key==='MIKRO CI' ? {key:'architect-mikro'} : PRODUCT_CATALOGUE.find(p=>p.label.toUpperCase()===key));
      const record=match && writerSpec(match.key);
      if(record) specs.set(match.key,{model:nameOf(match),...record});
      if(product && qReference[product.label]) found.set(product.label,{model:product.label,...sheets.get(product.label)});
      if(sheets.has(key)) found.set(key,{model:match && printedNames[match.key] || key,...sheets.get(key)});
    }
  }
  const evolve=[...selected].filter(p=>manualData.has(p.key));
  const evolveArrays=evolve.filter(p=>p.array).map(p=>p.label);
  const arrays=[...selected].filter(p=>p.array).map(p=>p.label);
  return found.size || selected.size || specs.size ? {product_sheet_guidance:{
    ...([...found.values()].some(m=>m.manual===subManual) ? {bassDesign} : {}),
    ...(specs.size ? {sourceWorkbook,specifications:[...specs.values()],
      authority:'The workbook is the sole product specification source. Internal context only. Use no other literature for ratings. Omit unverified facts, use only the supplied driver configuration. Never copy reference SPL to seats, combine operating conditions or replace published room results.',
      technologySource:'https://www.artcoustic.com/technology',
      technology:'Where relevant, explain one supported decision in the room. Separating bass placement from the screen channels can let the designer position dialogue with the image. Consider consistent tonal character across channels as an aim, not a guaranteed result. For overheads relate placement to the listening area. Avoid generic claims of clarity, efficiency or perfect matching.'} : {}),
    ...(selected.size ? {selection, applies_to:[...selected].map(nameOf)} : {}),
    ...(evolve.length ? {evolveDesign:ethos} : {}),
    ...(evolveArrays.length ? {evolveArrays,etaa} : {}),
    ...(arrays.length ? {arrays, arrayNote} : {}),
    rule:'Internal reading only. Choose a relevant design reason supported by the brief and allowed claims. Never quote file names or introduce figures, reasons or results from these notes.',
    models:[...found.values()]
  }} : {};
}