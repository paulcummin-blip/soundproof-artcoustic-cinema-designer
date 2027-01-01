// UAT-11C: presentation only. Read the existing full-precision placement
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
export const PRACTICAL_POSITION_TOLERANCE_M = 0.05;

// A complete bijection, rather than array order or a greedy nearest pair.
// This is never the matchingDesign / evidence-identity / installation authority.
function bijection(left,right,compatible) {
  if(left.length!==right.length) return false;
  const matched=new Array(right.length).fill(-1);
  function visit(i,seen) {
    for(let j=0;j<right.length;j++) {
      if(seen.has(j)||!compatible(left[i],right[j])) continue;
      seen.add(j);
      if(matched[j]===-1||visit(matched[j],seen)) {matched[j]=i;return true;}
    }
    return false;
  }
  return left.every((_,i)=>visit(i,new Set()));
}

export function samePracticalInstallation(a,b) {
  const A=a?.comparisonCentres,B=b?.comparisonCentres;
  const valid=p=>p&&[p.x,p.y,p.z].every(finite)&&['front','rear'].includes(p.placement);
  return Number.isInteger(a?.quantity) && a.quantity===b?.quantity && a.quantity>0 &&
    Array.isArray(A)&&Array.isArray(B)&&A.length===a.quantity&&B.length===b.quantity&&
    A.every(valid)&&B.every(valid)&&bijection(A,B,(p,q)=>p.placement===q.placement&&
      Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)<=PRACTICAL_POSITION_TOLERANCE_M+1e-12);
}

// Existing cancellation events are not rounded, discarded or re-scored.
// For near-identical placements a tiny frequency shift within the same
// depression must not look like a new problem merely because its band label
// changed. Use the existing frequency-overlap convention from practical
// differences and the existing materiality margin; require every affected seat
// and group event to match, in both directions.
function sameCancellationEvidence(a,b) {
  const valid=e=>[e.centreHz,e.widthHz,e.depthDb].every(finite)&&e.widthHz>0;
  const similar=(p,q)=>p.scope===q.scope&&String(p.seatId)===String(q.seatId)&&p.priority===q.priority&&
    Math.abs(p.centreHz-q.centreHz)<=Math.max(p.widthHz,q.widthHz)/2&&
    Math.abs(p.depthDb-q.depthDb)<material;
  const match=(A,B)=>{
    if(!A.every(valid)||!B.every(valid)) return false;
    const individual=E=>E.filter(e=>e.scope!=='group');
    const grouped=E=>E.filter(e=>e.scope==='group');
    // Group averages can merge two adjacent troughs when the recovery between
    // them crosses the detector boundary. Do not call that a changed installation
    // if all individually affected seats still match and every aggregate trough
    // has a counterpart of comparable depth in the same frequency region.
    return bijection(individual(A),individual(B),similar)&&
      grouped(A).every(p=>grouped(B).some(q=>similar(p,q)))&&
      grouped(B).every(q=>grouped(A).some(p=>similar(p,q)));
  };
  return match(a.preliminaryAcoustics.occupied,b.preliminaryAcoustics.occupied)&&match(events(a),events(b));
}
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
  const sameInstallation=samePracticalInstallation(before,after);
  const comparableEvents=sameCancellationEvidence(before,after);
  const matchedEvents=sameInstallation&&comparableEvents;
  const practical=comparePracticalEvidence(before.practical,after.practical,material);
  const differences=describePracticalDifferences(before.practical,after.practical,material);
  const standings=practicalStandings(practical);
  const {earned,notEarned}=judge(entry(before),entry(after));
  const safe=protectsPlacementSeats(before,after);
  const cancellationWin=!matchedEvents&&preferPracticalCancellation(before,[after])===after;
  const focusGain=!matchedEvents&&bandDepth(before,CANCELLATION_BANDS.focus)-bandDepth(after,CANCELLATION_BANDS.focus)>=material;
  const upperGain=!matchedEvents&&bandDepth(before,CANCELLATION_BANDS.upper)-bandDepth(after,CANCELLATION_BANDS.upper)>=material;
  let gain=null;
  if(safe) {
    if(cancellationWin&&(focusGain||upperGain)) gain=focusGain?'primaryFoundation':'primaryUpper';
    else if(earned&&benefitText[earned.metricId]) gain=earned.metricId;
    else if(meetsSeatingCriteria(after)&&!meetsSeatingCriteria(before)) gain='seatingTargets';
  }
  const a=seatLedMeasures(before),b=seatLedMeasures(after);
  const secondaryResponseWorse=finite(a[2])&&finite(b[2])&&b[2]-a[2]>=material;
  const primaryCancellationWorse=!matchedEvents&&[CANCELLATION_BANDS.focus,CANCELLATION_BANDS.upper]
    .some(band=>bandDepth(after,band)-bandDepth(before,band)>=material);
  const worsens=(i,limit)=>finite(a[i])&&finite(b[i])&&b[i]-a[i]>=limit;
  const practicalConcern=standings.find(x=>x.kind==='concern');
  const newFinding=!matchedEvents&&differences?.concerns?.find(x=>x.id.startsWith('cancellation.'));
  const newSeatEvent=after.preliminaryAcoustics.occupied.find(e=>e.scope==='seat'&&
    !before.preliminaryAcoustics.occupied.some(p=>p.scope==='seat'&&String(p.seatId)===String(e.seatId)&&
      Math.abs(p.centreHz-e.centreHz)<=Math.max(p.widthHz,e.widthHz)/2));
  const concernText = newFinding
    ? 'but a significant '+(newFinding.id.endsWith('foundation')?'low-bass':'upper-bass')+' cancellation is introduced'
    : newSeatEvent ? 'but a significant cancellation is introduced at a '+(newSeatEvent.priority==='primary'?'Primary':'Secondary')+' seat'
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
  const acousticEquivalent=comparableSeats&&comparableSpread&&safe&&protectsPlacementSeats(after,before)&&
    (before.quantity!==after.quantity || (finite(output(before))&&finite(output(after)))) &&
    (matchedEvents||comparableCancellations(before,after)) && !standings.length &&
    !earned && !cancellationWin && !judge(entry(after),entry(before)).earned;
  const exactPracticalMatch=signatures(before)===signatures(after)&&
    !differences?.strengths?.length&&!differences?.concerns?.length;
  const equivalent=acousticEquivalent && comparableEvents && (matchedEvents ||
    (exactPracticalMatch&&meetsSeatingCriteria(before)===meetsSeatingCriteria(after)));
  // Close placements can straddle a preliminary qualification boundary by a
  // negligible fraction. Keep the actual verdict/limitation, not a claim of
  // meaningful improvement or a reason to move cabinets by millimetres.
  if(equivalent && gain==='seatingTargets') gain=null;
  const observedGain=gain || (focusGain?'primaryFoundation':upperGain?'primaryUpper':
    (earned?.metricId || (notEarned?.improvementDb>=material?notEarned.metricId:null)));
  return {gain,observedGain,concern,equivalent,sameInstallation};
}

// Qualification and recommendation are different things. A green outline
// denotes relative placement preference, not an acoustic pass or RP22 result.
const absoluteBenefit = (o,adequate) => {
  if(!events(o).some(e=>cancellationInBand(e,CANCELLATION_BANDS.focus))) {
    return adequate ? 'Good low-bass foundation for calibration at Primary seats.'
      : 'No significant 30–60 Hz cancellations predicted at Primary seats.';
  }
  return adequate ? 'Consistent bass predicted across the seating area.'
    : 'Preferred starting point for further bass optimisation.';
};
function limitation(o,previews) {
  const q=evidence(o);
  const cancellations=o.preliminaryAcoustics.occupied;
  const low=cancellations.some(e=>cancellationInBand(e,CANCELLATION_BANDS.focus));
  const upper=cancellations.some(e=>cancellationInBand(e,CANCELLATION_BANDS.upper));
  const other=cancellations.some(e=>cancellationInBand(e,CANCELLATION_BANDS.standard));
  if(o.recommendation.status!=='recommended'||severe(o,previews)) {
    if(low&&upper) return 'Significant low- and upper-bass cancellations remain.';
    if(low) return 'Significant low-bass cancellations remain.';
    if(upper) return 'Significant upper-bass cancellations remain.';
    if(other) return 'Significant bass cancellations remain.';
    const groups=new Set((q.failures||[]).map(f=>f.group));
    if(groups.has('primary')&&groups.has('secondary')) return 'Further bass optimisation is needed across the seating area.';
    if(groups.has('primary')) return 'Further bass optimisation is needed at Primary seats.';
    if(groups.has('secondary')) return 'Further bass optimisation is needed at Secondary seats.';
    if(groups.has('rsp')) return 'Reference-seat response still needs optimisation.';
    return 'Further bass optimisation is needed to meet the placement targets.';
  }
  return '';
}
const comparativeBenefit = ({gain,observedGain,concern}) => {
  const phrase=benefitText[gain || observedGain];
  if(!phrase) return '';
  return concern ? phrase.replace(/\.$/,'')+', '+concern+'.' : phrase;
};

// UAT-11B: a separate commercial sentence, earned by the existing comparison.
// The detailed technical evidence and every engineering qualification remain
// unchanged. The preferred card gets one commercial sentence.
const commercialBenefitText={
  primaryResponse:'Smoother bass at Primary seats.',
  primary:'More consistent bass at Primary seats.',
  secondary:'More consistent bass at Secondary seats.',
  foundation:'Smoother low bass across the seating area.',
  upperBass:'Smoother upper bass across the seating area.',
  consistency:'More consistent bass across the seating area.',
  primaryFoundation:'Smoother low bass at Primary seats.',
  primaryUpper:'Smoother upper bass at Primary seats.',
};

export function buildCommercialPlacementAdvice(options, assessmentReady, previews) {
  const cards=new Map();
  const list=(options||[]).filter(Boolean);
  if(!assessmentReady||!list.length) return {cards,message:''};
  const seatIdentity=o=>o.practical.seats.map(s=>[String(s.seatId),s.priority].join(':')).sort().join('|');
  const scope=o=>typeof o.fingerprint==='string'?o.fingerprint.split('|')[0]:null;
  if(list.some(o=>!hasEvidence(o)) || list.some(o=>seatIdentity(o)!==seatIdentity(list[0])) ||
    !scope(list[0]) || list.some(o=>scope(o)!==scope(list[0]))) return {cards,message:'Complete the placement assessment before comparing acoustic benefits.'};

  const ranked=orderPreliminaryLayouts(list);
  const current=list.find(o=>o.isCurrent);
  const eligible=o=>meetsSeatingCriteria(o)&&!severe(o,previews);
  const suitable=ranked.filter(eligible);
  // If nothing satisfies every preliminary seat target, keep comparing using
  // the existing seat-led authority. Never change the qualification itself.
  const pool=suitable.length?suitable:ranked;
  const comparisons=new Map(current?list.filter(o=>o!==current).map(o=>[o.evidenceKey,compare(current,o)]):[]);
  // One commercial preference, not a new engineering rank. Move only for an
  // unambiguous material gain, not a qualification-boundary crossing alone.
  // The existing eligible/ranked order still governs which alternative wins.
  let leader=pool[0];
  if(current) {
    leader=pool.find(o=>{
      const c=comparisons.get(o.evidenceKey);
      return o!==current && c?.gain && c.gain!=='seatingTargets' && !c.concern && !c.equivalent;
    }) || current;
  } else if(leader) {
    const baseline=leader;
    leader=pool.filter(o=>o.quantity<baseline.quantity&&compare(baseline,o).equivalent)
      .sort((a,b)=>a.quantity-b.quantity)[0] || baseline;
  }
  const simpler=leader && ranked.filter(o=>o.quantity<leader.quantity&&compare(leader,o).equivalent)
    .sort((a,b)=>a.quantity-b.quantity)[0];
  const simplerQuantity=simpler?.quantity ?? null;
  for(const option of list) {
    const approved=option===leader;
    const relative=comparisons.get(option.evidenceKey);
    let description='', commercialDescription='';
    if(approved) {
      description=relative?.gain&&!relative.concern?comparativeBenefit(relative):absoluteBenefit(option,eligible(option));
      if(relative?.gain&&!relative.concern) commercialDescription=commercialBenefitText[relative.gain]||'';
      else if(eligible(option)) commercialDescription=events(option).some(e=>cancellationInBand(e,CANCELLATION_BANDS.focus))
        ? 'Consistent bass across the seating area.' : 'Good low-bass foundation for calibration.';
      // The retained installation can also earn a positive, specific reason
      // for staying put. Use the existing comparison in reverse against a
      // genuinely less favourable same-quantity alternative, never against a
      // practically equivalent card or merely because of numerical rank.
      if(option===current) {
        const other=ranked.find(o=>o!==current&&o.quantity===current.quantity&&o!==leader&&
          (comparisons.get(o.evidenceKey)?.concern||!comparisons.get(o.evidenceKey)?.gain));
        if(other) {
          const retain=compare(other,current);
          if(retain.gain&&!retain.concern&&retain.gain!=='seatingTargets') {
            description=comparativeBenefit(retain);
            commercialDescription=commercialBenefitText[retain.gain]||'';
          }
        }
      }
      if(relative?.concern&&!relative.equivalent) {
        description=relative.observedGain?comparativeBenefit(relative):
          absoluteBenefit(option,eligible(option)).replace(/\.$/,'')+', '+relative.concern+'.';
        commercialDescription='';
      }
    } else if(relative?.observedGain) {
      description=comparativeBenefit(relative);
    }
    // Every actual limitation remains visible in Detailed Acoustic Analysis,
    // including on the layouts that do not get the commercial recommendation.
    const caution=limitation(option,previews);
    if(caution) description=description ? description.replace(/\.$/,'')+'; '+caution.charAt(0).toLowerCase()+caution.slice(1) : caution;
    if(option!==current && relative && !relative.gain && !relative.concern) {
      const reason=relative.sameInstallation ? 'Cabinet positions are within the practical 50 mm comparison; no material benefit over the starting layout is established.'
        : 'No material benefit over the starting layout is established.';
      description=description ? reason+' '+description : reason;
    }
    // The prominent card is always explicit, even when all options have
    // limitations. Never sell a trade-off as an unqualified acoustic upgrade.
    if(approved) {
      if(option===current) commercialDescription=option.planned
        ? 'Recommended — keep your planned layout.' : 'Recommended — keep your current layout.';
      else if(relative?.gain&&!relative.concern&&commercialBenefitText[relative.gain])
        commercialDescription='Recommended — '+commercialBenefitText[relative.gain].replace(/^./,c=>c.toLowerCase());
      else commercialDescription='Recommended — preferred starting layout.';
    } else commercialDescription='';
    cards.set(option.evidenceKey,{endorsed:approved,description,commercialDescription});
  }
  const message=leader&&!eligible(leader)
    ? 'The recommended layout is the preferred starting point; further bass optimisation is needed.'
    : '';
  return {cards,message,simplerQuantity};
}
