// UAT-11: presentation only. Read the existing full-precision placement
// evidence and materiality authorities. Never write a new rank, qualification,
// score, selected layout, source position, tuning or installed product.
import { bestAvailableScore } from '../stage1/stage1AcousticQualification';
import { presentationStateOf } from './stage1PresentationState';
import { judge, MEANINGFUL_IMPROVEMENT_DB as material, PRIMARY_DETERIORATION_LIMIT_DB as primaryLimit } from './stage1SimplerLayoutPreference';
import { comparePracticalEvidence, practicalStandings, describePracticalDifferences } from './stage1PracticalJudgement';
import { comparableCancellations, meetsSeatingCriteria, orderPreliminaryLayouts,
  preferPracticalCancellation, protectsPlacementSeats, seatLedMeasures } from './stage1CancellationJudgement';
import { CANCELLATION_BANDS, cancellationInBand, PRIMARY_NULL_SEVERE_DB } from './stage1PrimaryNullMarkers';

const evidence = o => o?.recommendation?.evidence;
const events = o => o?.preliminaryAcoustics?.primary ?? o?.primaryCancellations;
const output = o => o?.preliminaryAcoustics?.usefulOutputDb ?? o?.screening?.efficiencyIndicator;
const entry = o => ({quantity:o.quantity,evidence:evidence(o),practical:o.practical});
const finite = Number.isFinite;
const severe = (o,previews) => events(o)?.some(e=>cancellationInBand(e,CANCELLATION_BANDS.standard)&&e.depthDb>=PRIMARY_NULL_SEVERE_DB) ||
  previews?.get(o.evidenceKey)?.nullMarkers?.some(m=>m.severe);

function hasEvidence(o) {
  const q=evidence(o), p=o?.practical;
  if (!o?.ready || presentationStateOf(o)==='unable' || !bestAvailableScore(q) ||
      !Array.isArray(events(o)) || !Array.isArray(o.preliminaryAcoustics?.occupied) || !Array.isArray(p?.findings) || !Array.isArray(p?.seats) ||
      !p.seats.length || p.occupiedCount!==p.seats.length || !p.seats.some(s=>s.priority==='primary') ||
      !finite(q?.responseQuality?.primary?.worstDb) || !finite(q?.p20?.primary?.worstDb)) return false;
  if (p.seats.some(s=>s.priority==='secondary') &&
      (!finite(q?.p20?.secondary?.worstDb)||!finite(q?.responseQuality?.secondary?.worstDb))) return false;
  return p.seats.length===1 ||
    (finite(p.consistency?.occupied?.maxDb)&&finite(p.consistency?.occupied?.meanDb));
}

const bandDepth = (o,band) => Math.max(0,...events(o).filter(e=>e.scope!=='group'&&cancellationInBand(e,band)).map(e=>e.depthDb));
const benefitText = {
  primaryResponse:'Smoother predicted bass response at Primary seats.',
  primary:'More consistent bass predicted at Primary seats.',
  secondary:'More consistent bass predicted at Secondary seats.',
  foundation:'Smoother predicted low-bass response across the seating area.',
  upperBass:'Smoother predicted upper-bass response across the seating area.',
  consistency:'More consistent low bass predicted across the seating area.',
  primaryFoundation:'Less pronounced low-bass cancellations predicted at Primary seats.',
  primaryUpper:'Less pronounced upper-bass cancellations predicted at Primary seats.',
  seatingTargets:'Meets the placement-stage seating consistency targets.',
};

// No additional acoustic ranking. Existing materiality and guarded cancellation
// preference decide whether comparative language is earned. A material conflict
// is not marketed as a straightforward upgrade even if the numerical order wins.
function compare(before,after) {
  if (!hasEvidence(before)||!hasEvidence(after)) return {gain:null,concern:null,equivalent:false};
  const practical=comparePracticalEvidence(before.practical,after.practical,material);
  const differences=describePracticalDifferences(before.practical,after.practical,material);
  const standings=practicalStandings(practical);
  const {earned,notEarned}=judge(entry(before),entry(after));
  const safe=protectsPlacementSeats(before,after);
  const cancellationWin=preferPracticalCancellation(before,[after])===after;
  const focusGain=bandDepth(before,CANCELLATION_BANDS.focus)-bandDepth(after,CANCELLATION_BANDS.focus)>=material;
  const upperGain=bandDepth(before,CANCELLATION_BANDS.upper)-bandDepth(after,CANCELLATION_BANDS.upper)>=material;
  let gain=null;
  if(safe) {
    if(cancellationWin&&(focusGain||upperGain)) gain=focusGain?'primaryFoundation':'primaryUpper';
    else if(earned&&benefitText[earned.metricId]) gain=earned.metricId;
    else if(meetsSeatingCriteria(after)&&!meetsSeatingCriteria(before)) gain='seatingTargets';
  }
  const a=seatLedMeasures(before),b=seatLedMeasures(after);
  const secondaryResponseWorse=finite(a[2])&&finite(b[2])&&b[2]-a[2]>=material;
  const primaryCancellationWorse=[CANCELLATION_BANDS.focus,CANCELLATION_BANDS.upper]
    .some(band=>bandDepth(after,band)-bandDepth(before,band)>=material);
  const worsens=(i,limit)=>finite(a[i])&&finite(b[i])&&b[i]-a[i]>=limit;
  const practicalConcern=standings.find(x=>x.kind==='concern');
  const newFinding=differences?.concerns?.find(x=>x.id.startsWith('cancellation.'));
  const concernText = newFinding
    ? 'but a significant '+(newFinding.id.endsWith('foundation')?'low-bass':'upper-bass')+' cancellation is introduced'
    : practicalConcern?.side==='consistency' ? 'but low bass is less consistent across the seating area'
    : practicalConcern ? 'but the '+(practicalConcern.region==='foundation'?'low-bass':'upper-bass')+' response is less smooth'+
      (practicalConcern.side.startsWith('primary')?' at Primary seats':practicalConcern.side.startsWith('secondary')?' at Secondary seats':' across the seating area')
    : null;
  const concern= !safe ? (worsens(0,primaryLimit) ? 'but individual Primary-seat response is less smooth'
    : worsens(1,primaryLimit) ? 'but bass is less consistent at Primary seats'
    : worsens(3,material) ? 'but bass is less consistent at Secondary seats'
    : 'but predicted useful output is lower')
    : primaryCancellationWorse ? 'but Primary-seat cancellations become deeper'
    : secondaryResponseWorse ? 'but Secondary-seat response becomes less even'
    : concernText;
  // Missing evidence is never equivalence. Mutual protection, existing
  // material margins, no practical differences and no earned gain in either
  // direction are required. RSP alone is not a placement objective.
  const comparableSeats=[0,1,2,3].every(i=> (!finite(a[i])&&!finite(b[i])) ||
    (finite(a[i])&&finite(b[i])&&Math.abs(a[i]-b[i])<material));
  const spread=practical.consistency;
  const comparableSpread=before.practical.seats.length===1&&after.practical.seats.length===1 ||
    (finite(spread.deltaDb)&&finite(spread.meanDeltaDb)&&Math.abs(spread.deltaDb)<material&&Math.abs(spread.meanDeltaDb)<material);
  const signatures=o=>o.preliminaryAcoustics.occupied.filter(e=>e.scope!=='group')
    .map(e=>[String(e.seatId),e.priority,...[CANCELLATION_BANDS.focus,CANCELLATION_BANDS.upper].map(band=>Number(cancellationInBand(e,band)))].join(':')).sort().join('|');
  const equivalent=signatures(before)===signatures(after) && meetsSeatingCriteria(before)===meetsSeatingCriteria(after) &&
    comparableSeats&&comparableSpread&&safe&&protectsPlacementSeats(after,before)&&
    (before.quantity!==after.quantity || (finite(output(before))&&finite(output(after)))) &&
    comparableCancellations(before,after) && !standings.length &&
    !differences?.strengths?.length && !differences?.concerns?.length &&
    !gain && !judge(entry(after),entry(before)).earned;
  const observedGain=gain || (focusGain?'primaryFoundation':upperGain?'primaryUpper':
    (earned?.metricId || (notEarned?.improvementDb>=material?notEarned.metricId:null)));
  return {gain,observedGain,concern,equivalent};
}

const absoluteBenefit = o => {
  if(!events(o).some(e=>cancellationInBand(e,CANCELLATION_BANDS.focus)))
    return 'Good low-bass foundation for calibration at Primary seats.';
  return 'Consistent bass predicted across the seating area.';
};
const comparativeBenefit = ({gain,observedGain,concern}) => {
  const phrase=benefitText[gain || observedGain];
  if(!phrase) return '';
  return concern ? phrase.replace(/\.$/,'')+', '+concern+'.' : phrase;
};

export function buildCommercialPlacementAdvice(options, assessmentReady, previews) {
  const cards=new Map();
  const list=(options||[]).filter(Boolean);
  if(!assessmentReady||!list.length) return {cards,message:''};
  const seatIdentity=o=>o.practical.seats.map(s=>[String(s.seatId),s.priority].join(':')).sort().join('|');
  if(list.some(o=>!hasEvidence(o)) || list.some(o=>seatIdentity(o)!==seatIdentity(list[0]))) return {cards,message:'Complete the placement assessment before comparing acoustic benefits.'};

  const ranked=orderPreliminaryLayouts(list);
  const current=list.find(o=>o.isCurrent);
  const eligible=o=>meetsSeatingCriteria(o)&&!severe(o,previews);
  const suitable=ranked.filter(eligible);
  const comparisons=new Map(current?list.filter(o=>o!==current).map(o=>[o.evidenceKey,compare(current,o)]):[]);
  // Prefer retaining the starting layout unless existing evidence earns a
  // meaningful and unconflicted change. Order among the actual alternatives
  // remains the existing seat-led order, not a new score.
  let leader=suitable[0];
  if(current&&eligible(current)) {
    leader=suitable.find(o=>o!==current&&comparisons.get(o.evidenceKey)?.gain&&!comparisons.get(o.evidenceKey)?.concern)||current;
  }
  let endorsed=[];
  if(leader) {
    endorsed=[leader];
    for(const candidate of suitable) {
      if(candidate!==leader&&endorsed.every(peer=>compare(peer,candidate).equivalent)) {
        // Do not promote an unresolved trade-off against the starting design.
        const againstCurrent=comparisons.get(candidate.evidenceKey);
        if(current&&eligible(current)&&againstCurrent?.concern) continue;
        endorsed.push(candidate);
      }
    }
  }
  for(const option of list) {
    const approved=endorsed.includes(option);
    const relative=comparisons.get(option.evidenceKey);
    let description='';
    if(approved) {
      description=relative?.gain&&!relative.concern?comparativeBenefit(relative):absoluteBenefit(option);
      // A candidate newly meeting seating targets may still involve a trade-off.
      if(relative?.concern) description=relative.gain?comparativeBenefit(relative):
        absoluteBenefit(option).replace(/\.$/,'')+', '+relative.concern+'.';
    } else if(relative?.observedGain) {
      description=comparativeBenefit(relative);
    }
    cards.set(option.evidenceKey,{endorsed:approved,description});
  }
  let message='';
  if(!endorsed.length) {
    message=list.some(o=>o.preliminaryAcoustics.occupied.length)
      ? 'Significant bass cancellations remain. Review seating or placement before calibration.'
      : 'Further placement or bass optimisation is needed to meet the seating targets.';
  }
  return {cards,message};
}
