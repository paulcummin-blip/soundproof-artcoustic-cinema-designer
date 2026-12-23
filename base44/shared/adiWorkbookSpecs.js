// Extracted from the named workbook only. Keys join to existing products.
// SPL in dB at 1 m. Standard CF6 peak is separate from filtered results.
export const sourceWorkbook='1. New specs Dolby Style 19-11-2026.xlsx';
// ADI-WRITER-03B.1, confirmed by Paul, 23 Dec 2026: Spitfire Cloud and ARCHITECT 4-2 Mk II
// are technically equivalent, so one approved record serves both names. It is never the
// record of the original ARCHITECT 4-2, which is a different product. The column's separate
// 132 dB and 138 dB entries are not approved for either loudspeaker and are left out.
const cloudAndArchitectMk2={"source":"Specs Spitfire Q series!J","rangeHz":[100,20000],"usableLFminus6Hz":97,"coverageHV":[90,45],"ohms":4,"sensitivity1W":98,"powerW":120,"continuous1m":114,"peakCF6_1m":120,"drivers":"Four 3-inch drive units and two 1-inch ring radiators"};
const records={
  'spitfire-cloud': cloudAndArchitectMk2,
  'architect-4-2-mk2': cloudAndArchitectMk2,
  'evolve-1': {"source":"Specs Evolve Series!H","rangeHz":[120,20000],"usableLFminus6Hz":118,"coverageHV":[90,90],"ohms":8,"sensitivity1W":93,"powerW":30,"continuous1m":104,"peakCF6_1m":110,"drivers":"FR – 3” woofer (x 1)"},
  'evolve-1-1': {"source":"Specs Evolve Series!N","rangeHz":[90,40000],"usableLFminus6Hz":87,"coverageHV":[90,90],"ohms":8,"sensitivity1W":93,"powerW":30,"continuous1m":102,"peakCF6_1m":108,"drivers":"FR – 3” woofer (x 1) HF 1.5” (x 1)"},
  'evolve-2-1': {"source":"Specs Evolve Series!P","rangeHz":[90,40000],"usableLFminus6Hz":87,"coverageHV":[70,90],"ohms":4,"sensitivity1W":97,"powerW":60,"continuous1m":108,"peakCF6_1m":114,"drivers":"FR – 3” woofer (x 2) HF 1.5” (x 1)"},
  'evolve-3-1': {"source":"Specs Evolve Series!R","rangeHz":[80,40000],"usableLFminus6Hz":77,"coverageHV":[90,90],"ohms":3,"sensitivity1W":97,"powerW":90,"continuous1m":110,"peakCF6_1m":116,"drivers":"FR – 3” woofer (x 3) HF 1.5” (x 1)"},
  'evolve-4-2': {"source":"Specs Evolve Series!T","rangeHz":[85,40000],"usableLFminus6Hz":82,"coverageHV":[90,58],"ohms":4,"sensitivity1W":96,"powerW":120,"continuous1m":113,"peakCF6_1m":119,"drivers":"FR – 3” woofer (x 4) HF 1.5” (x 2)"},
  // Specs Evolve Series V12 corrected by Paul, 22 Dec 2026. Manual p.15 agrees.
  'evolve-6-3': {"source":"Specs Evolve Series!V","rangeHz":[90,40000],"usableLFminus6Hz":87,"coverageHV":[90,54],"ohms":4,"sensitivity1W":100,"powerW":180,"continuous1m":118,"peakCF6_1m":124,"drivers":"Six 3-inch drive units and three 1.5-inch tweeters"},
  'evolve-8-4': {"source":"Specs Evolve Series!X","rangeHz":[95,30000],"usableLFminus6Hz":92,"coverageHV":[90,50],"ohms":3,"sensitivity1W":102,"powerW":240,"continuous1m":120,"peakCF6_1m":126,"drivers":"FR – 3” woofer (x 8) HF 1.5” (x 4)"},
  'c4-1': {"source":"Specs Evolve Series!B","rangeHz":[80,40000],"usableLFminus6Hz":77,"coverageHV":[90,90],"ohms":8,"sensitivity1W":98,"powerW":120,"continuous1m":109,"peakCF6_1m":115,"drivers":"MF – 3” woofer (x 4) HF – 1.5” woofer (x 1)"},
  'c-1': {"source":"Specs Evolve Series!F","rangeHz":[90,40000],"usableLFminus6Hz":87,"coverageHV":[70,90],"ohms":4,"sensitivity1W":96,"powerW":60,"continuous1m":108,"peakCF6_1m":114,"drivers":"FR – 3” woofer (x 2) HF 1.5” (x 1)"},
  'architect-2-1': {"source":"Specs Architect Series!B","rangeHz":[80,40000],"usableLFminus6Hz":77,"coverageHV":[70,90],"ohms":4,"sensitivity1W":97,"powerW":60,"continuous1m":108,"peakCF6_1m":114,"drivers":"FR – 3” woofer (x 2) HF 1.5” (x 1)"},
  'architect-4-2': {"source":"Specs Architect Series!D","rangeHz":[80,40000],"usableLFminus6Hz":77,"coverageHV":[90,60],"ohms":4,"sensitivity1W":97,"powerW":120,"continuous1m":113,"peakCF6_1m":119,"drivers":"FR – 3” woofer (x 4) HF 1.5” (x 2)"},
  'mikro': {"source":"Specs Mikro Series!D","rangeHz":[300,20000],"usableLFminus6Hz":297,"coverageHV":[90,90],"ohms":8,"sensitivity1W":86,"powerW":15,"continuous1m":102,"peakCF6_1m":108,"drivers":"FR – 1.5” full range (x 1) passive radiator (x1)"},
  // MIKRO Ci is a product of its own, read from its own column. The figures coincide with MIKRO.
  'architect-mikro': {"source":"Specs Mikro Series!B","rangeHz":[300,20000],"usableLFminus6Hz":297,"coverageHV":[90,90],"ohms":8,"sensitivity1W":86,"powerW":15,"continuous1m":102,"peakCF6_1m":108,"drivers":"FR – 1.5” full range (x 1) passive radiator (x1)"},
  'q4-3': {"source":"Specs Spitfire Q series!B","rangeHz":[100,20000],"usableLFminus6Hz":97,"coverageHV":[90,45],"ohms":4,"sensitivity1W":98,"powerW":120,"continuous1m":114,"peakCF6_1m":120,"drivers":"LF – 3” woofer (x 4) HF – 1” Ring Radiator (x 2)"},
  'q6-3': {"source":"Specs Spitfire Q series!D","rangeHz":[100,20000],"usableLFminus6Hz":97,"coverageHV":[90,45],"ohms":4,"sensitivity1W":100,"powerW":180,"continuous1m":118,"peakCF6_1m":124,"drivers":"LF – 3” woofer (x 6) HF – 1\" Ring Radiator (x 2)"},
  'q4-5': {"source":"Specs Spitfire Q series!F","rangeHz":[50,20000],"usableLFminus6Hz":40,"coverageHV":[90,40],"ohms":4,"sensitivity1W":99,"powerW":400,"continuous1m":122,"peakCF6_1m":128,"drivers":"LF – 5.5” woofer (x 4) HF – 1\" Ring Radiator (x 4)","continuousHPF100Hz1m":125,"peakHPF100Hz1m":131},
  'q8-5': {"source":"Specs Spitfire Q series!H","rangeHz":[50,20000],"usableLFminus6Hz":40,"coverageHV":[90,35],"ohms":4,"sensitivity1W":103,"powerW":800,"continuous1m":128,"peakCF6_1m":134,"drivers":"LF – 5.5” woofer (x 8) HF – 1\" Ring Radiator (x 6)","continuousHPF100Hz1m":132,"peakHPF100Hz1m":138},
  'sub2-12': {"source":"Specs Subs!I","rangeHz":[25,170],"usableLFminus6Hz":22,"coverageHV":"omni","ohms":4,"sensitivity1W":94,"powerW":350,"continuous1m":120,"peakCF6_1m":126,"drivers":"LF – 12” woofer (x 1)","continuous30Hz1m":118},
  'sub3-12': {"source":"Specs Subs!K","rangeHz":[25,170],"usableLFminus6Hz":22,"coverageHV":"omni","ohms":8,"sensitivity1W":97,"powerW":700,"continuous1m":125,"peakCF6_1m":131,"drivers":"LF – 12” woofer (x 2)","continuous30Hz1m":122},
  'sub4-12': {"source":"Specs Subs!M","rangeHz":[15,170],"usableLFminus6Hz":12,"coverageHV":"omni","ohms":4,"sensitivity1W":99,"powerW":1400,"continuous1m":126,"peakCF6_1m":132,"drivers":"LF – 12” woofer (x 4)","continuous30Hz1m":126},
};
export function writerSpec(key){
  if(!Object.hasOwn(records,key)) return null;
  return {...records[key]};
}