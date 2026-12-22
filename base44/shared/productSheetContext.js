// Artcoustic product sheets supplied 22 December 2026, page 1.
// Background for editorial selection only. No engineering inputs or new claims.
const sheets = new Map();
function add(name, file, context) {
  sheets.set(name, {source:file+'.pdf',context});
}
for (const size of ['1-1','2-1','3-1','4-2','6-3','8-4']) {
  const name='EVOLVE '+size;
  add(name,'SL '+name, ['1-1','2-1'].includes(size)
    ? 'Compact square cabinet. Consider space for the specified channel where the design records a constraint.'
    : 'Slim cabinet. Consider mounting depth where relevant. Several models share the same front dimensions, so use the project assessment for output at the seats.');
}
add('ARCHITECT 2-1','SL ARCHITECT 2-1','Recessed wall or ceiling installation. Use the scheduled role and recorded mounting position.');
for (const [size,width] of Object.entries({S:1094,M:1227,L:1449,XL:1672,XXL:1904,XXXL:2180})) {
  const name='MULTI SOUNDBAR '+size+' '+width;
  add(name,'SL '+name,'Single-channel and LCR wiring have different ratings. Only discuss the documented configuration. Never infer wiring from the width.');
}
for(const n of [2,3]) add('SUB'+n+'-12','SUB '+n+'-12 SUBWOOFER',
  (n===2?'Single long-throw driver':'Twin long-throw drivers')+' in a bandpass enclosure. Use only the published room predictions for extension, output and consistency. Never infer spare output.');
add('ABFUSER','ABFUSER','Acoustic treatment with absorption and diffusion. Only explain the recorded treatment plan. Never infer a measured improvement.');

export function sheetContext(pack) {
  if (pack?.options?.length!==1) return {};
  const rows=pack.options[0]?.facts?.system?.products;
  if(!Array.isArray(rows)) return {};
  const found=new Map();
  for(const row of rows) {
    for(const item of String(row?.value||'').toUpperCase().split(/[,/+·]/)) {
      const key=item.trim().replace(/\s+/g,' ').replace(/^(?:ARTCOUSTIC )?(?:SL )?/,'')
        .replace(/\s*[×X]\s*\d+$/,'').replace(/^SUB ?([23]-12)(?: SUBWOOFER)?$/,'SUB$1');
      if(sheets.has(key)) found.set(key,{model:key,...sheets.get(key)});
    }
  }
  return found.size ? {product_sheet_guidance:{
    rule:'Internal reading only. Choose a relevant design reason supported by the brief and allowed claims. Never quote file names or introduce figures, reasons or results from these notes.',
    models:[...found.values()]
  }} : {};
}
