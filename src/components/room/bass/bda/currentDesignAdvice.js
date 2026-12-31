import { judge } from './stage1SimplerLayoutPreference';
import { presentationStateOf } from './stage1PresentationState';
import { preferredComparisonQuantity } from './stage1AssessmentSummary';
import { buildComparisonModel } from './stage1ComparisonModel';
import { preferPracticalCancellation } from './stage1CancellationJudgement';

const states = ['recommended','primary','optimise','unable'];
const entry = o=>({quantity:o.quantity,evidence:o.recommendation.evidence,practical:o.practical});
export function compareWithDesign(current,option) {
  const before=states.indexOf(presentationStateOf(current)), after=states.indexOf(presentationStateOf(option));
  if (before===3 || after===3) return {better:false};
  const {earned,notEarned}=judge(entry(current),entry(option));
  const lower=after>before;
  const gain=after<before;
  const blocked=notEarned?.reason==='primary_deterioration' || notEarned?.reason==='practical_weaker';
  const cancellationGain = after === before && preferPracticalCancellation(current, [option]) === option;
  return {better:!lower && (cancellationGain || (!blocked && (gain || !!earned))),after,earned};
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
  return {ordered:[current,...alternatives],preferredKey:eligible?best.evidenceKey:null};
}