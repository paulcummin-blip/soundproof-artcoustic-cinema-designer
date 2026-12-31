import { judge } from './stage1SimplerLayoutPreference';
import { presentationStateOf } from './stage1PresentationState';
import { bestAcousticLayoutKeys } from './stage1LayoutCardCopy';
import { chooseSeatLedPlacement, meetsSeatingCriteria, orderPreliminaryLayouts, protectsPlacementSeats } from './stage1CancellationJudgement';

const states = ['recommended','primary','optimise','unable'];
const entry = o=>({quantity:o.quantity,evidence:o.recommendation.evidence,practical:o.practical});
export function compareWithDesign(current,option) {
  const before=states.indexOf(presentationStateOf(current)), after=states.indexOf(presentationStateOf(option));
  if (before===3 || after===3) return {better:false};
  const {earned,notEarned}=judge(entry(current),entry(option));
  const lower=after>before && !(meetsSeatingCriteria(current) && meetsSeatingCriteria(option));
  const gain=after<before;
  const blocked=notEarned?.reason==='primary_deterioration' || notEarned?.reason==='practical_weaker';
  const seatLed = chooseSeatLedPlacement(current, [option]) === option;
  return {better: !lower && protectsPlacementSeats(current, option) && (seatLed || (!blocked && (gain || !!earned))),after,earned};
}

// The original ADI preference stays intact. Use its evidence key, never its
// quantity alone, to distinguish e.g. two behind the screen from two at the rear.
export function compareDesigns(current,options) {
  if (!current) {
    const keys = bestAcousticLayoutKeys(options);
    const leader = keys.length === 1 && options.find(o => o?.evidenceKey === keys[0]);
    return {ordered: options, preferredKey: leader && ['recommended','primary'].includes(presentationStateOf(leader)) ? leader.evidenceKey : null};
  }
  const alternatives=options.filter(o=>o && o.evidenceKey!==current.evidenceKey).map(o=>({
    ...o,comparison:compareWithDesign(current,o),
  }));
  const gains=alternatives.filter(o=>o.comparison.better);
  const choice=orderPreliminaryLayouts(gains)[0];
  const best=choice || current;
  const eligible=['recommended','primary'].includes(presentationStateOf(best));
  return {ordered:[current,...alternatives],preferredKey:eligible?best.evidenceKey:null};
}