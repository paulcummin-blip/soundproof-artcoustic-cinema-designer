import { judge, MEANINGFUL_IMPROVEMENT_DB } from './stage1SimplerLayoutPreference';
import { presentationStateOf } from './stage1PresentationState';
import { preferredComparisonQuantity } from './stage1AssessmentSummary';
import { buildComparisonModel } from './stage1ComparisonModel';

const states = ['recommended','primary','optimise','unable'];
const entry = o=>({quantity:o.quantity,evidence:o.recommendation.evidence,practical:o.practical});
const names = {
  primaryResponse:'The worst primary seat is closer to the target',
  primary:'Bass is more consistent across the primary seats',
  secondary:'Bass is more consistent across the secondary seats',
  foundation:'Low bass improves across the seats',
  upperBass:'The shared upper-bass dip is smaller',
  consistency:'Bass is more consistent between seats below 80 Hz',
};
const amount = db=>Math.round(Math.abs(db))+' dB';
const difference = (a,b)=>Number.isFinite(a)&&Number.isFinite(b)?b-a:null;

export function compareWithDesign(current,option) {
  const before=states.indexOf(presentationStateOf(current)), after=states.indexOf(presentationStateOf(option));
  if (before===3 || after===3) return {text:'A complete comparison is unavailable.'};
  const a=entry(current), b=entry(option);
  const {earned,notEarned}=judge(a,b);
  const loss=difference(a.evidence.p20?.secondary?.worstDb,b.evidence.p20?.secondary?.worstDb);
  const lower=after>before;
  const gain=after<before;
  const primaryLoss=notEarned?.reason==='primary_deterioration';
  let text;
  if (earned) {
    text=names[earned.metricId]+' by about '+amount(earned.improvementDb)+'.';
    if (earned.concern?.hz) text+=' Check the response around '+Math.round(earned.concern.hz)+' Hz.';
  } else if (primaryLoss) text='The gain in '+notEarned.metric+' comes with a primary seat penalty of about '+amount(notEarned.primaryChangeDb)+'.';
  else if (notEarned?.reason==='practical_weaker') text='The gain in '+notEarned.metric+' comes with a deeper bass problem'+(notEarned.practicalHz?' near '+Math.round(notEarned.practicalHz)+' Hz':' elsewhere')+'.';
  else if (notEarned?.reason==='rsp_only') text='The reference position improves, with little benefit across the seats.';
  else if (gain) text=after===0?'This layout meets the criteria across the seating area.':'This layout meets the criteria at the reference position and primary seats.';
  else if (lower) text=after===1?'Secondary seating falls outside the design criteria.':'The reference position or primary seating falls outside the design criteria.';
  else text='No clear improvement over your layout.';
  if (lower && earned) text+=' Overall suitability is lower.';
  if (loss>=MEANINGFUL_IMPROVEMENT_DB) text+=' Secondary seats vary by about '+amount(loss)+' more from the reference position.';
  const blocked=primaryLoss || notEarned?.reason==='practical_weaker';
  return {text,better:!lower && !blocked && (gain || !!earned),after};
}

// The original ADI preference stays intact. Use its evidence key, never its
// quantity alone, to distinguish e.g. two behind the screen from two at the rear.
export function compareDesigns(current,options,seats) {
  const preferred=preferredComparisonQuantity(buildComparisonModel(options,seats));
  const original=options.find(o=>o?.quantity===preferred);
  if (!current) return {ordered:options,preferredKey:original?.evidenceKey};
  const alternatives=options.filter(o=>o && o.evidenceKey!==current.evidenceKey).map(o=>({
    ...o,comparison:compareWithDesign(current,o),
  }));
  const gains=alternatives.filter(o=>o.comparison.better).sort((a,b)=>a.comparison.after-b.comparison.after);
  const choice=gains.find(o=>o.evidenceKey===original?.evidenceKey && o.comparison.after===gains[0].comparison.after) || gains[0];
  const best=choice || current;
  const eligible=['recommended','primary'].includes(presentationStateOf(best));
  const name=choice && (choice.quantity+' '+(choice.quantity===1?'subwoofer':'subwoofers')+' · '+choice.familyLabel);
  const advice=choice ? (eligible?'ADI recommends ':'Worth exploring — ')+name+'. '+choice.comparison.text :
    !eligible?'Your layout still has areas to improve. None of these alternatives offers a clear overall gain.':
    presentationStateOf(current)==='primary'?'Keep your layout for primary seating. Secondary seating could still improve.':
    'Keep your current layout. It works well across the seating area and the alternatives offer no clear overall gain.';
  return {ordered:[current,...alternatives],preferredKey:eligible?best.evidenceKey:null,advice};
}
