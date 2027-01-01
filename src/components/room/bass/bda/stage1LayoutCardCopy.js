import { presentationStateOf } from './stage1PresentationState';
import { bestAvailableScore } from '../stage1/stage1AcousticQualification';
import { roundDb } from './stage1QualificationDisplay';
import { comparableCancellations, orderPreliminaryLayouts, seatLedMeasures } from './stage1CancellationJudgement';
import { buildCommercialPlacementAdvice } from './stage1CommercialPlacementAdvice';

// UAT-11B: positional labels are display only. Use the precise evaluated
// acoustic centre where available, retaining the nominal wall-coordinate
// meaning of a verified corner. Never relabel an approximate position as
// a quarter/third merely because it falls within acoustic equivalence.
const LABEL_MARGIN_M = .001;
const close = (x,y) => Math.abs(x-y) <= LABEL_MARGIN_M;
function percent(x,width) {
  const value=x/width*100;
  // Show whole percentages whenever that is faithful to the evaluated
  // position, otherwise retain the precision needed to distinguish choices.
  for(const digits of [0,1,2]) {
    const rounded=Number(value.toFixed(digits));
    if(Math.abs(rounded-value)*width/100<=.0005 || digits===2) return String(rounded)+'%';
  }
}
function wallDescription(coords, width) {
  const sorted=coords.slice().sort((a,b)=>a.x-b.x);
  const xs=sorted.map(c=>c.x);
  const corner=(c,side)=>c.onWall && close(c.wallX,side*width);
  if(xs.length===1) {
    if(corner(sorted[0],0)) return 'Left corner';
    if(corner(sorted[0],1)) return 'Right corner';
    if(close(xs[0],width/2)) return 'Centre';
    // A single offset must identify its side, not just say quarter/third.
    if(close(xs[0],width/4)) return '¼ width from left';
    if(close(xs[0],width*3/4)) return '¼ width from right';
    if(close(xs[0],width/3)) return '⅓ width from left';
    if(close(xs[0],width*2/3)) return '⅓ width from right';
  }
  if(xs.length===2) {
    if(corner(sorted[0],0)&&corner(sorted[1],1)) return 'Corners';
    if(close(xs[0],width/4)&&close(xs[1],width*3/4)) return '¼ width';
    if(close(xs[0],width/3)&&close(xs[1],width*2/3)) return '⅓ width';
  }
  return xs.map(x=>percent(x,width)).join(' / ')+' width';
}

export function layoutPlacementLabel(label, option, roomDims) {
  const coords=option?.coordinates, width=roomDims?.widthM,length=roomDims?.lengthM;
  if(width>0 && length>0 && coords?.length && coords.every(c=>Number.isFinite(c.x)&&Number.isFinite(c.y))) {
    // Both arrays are assembled in the source order of this exact candidate;
    // their values must not be altered, rounded or used as an acoustic match.
    const centres=option.comparisonCentres;
    const exact=Array.isArray(centres)&&centres.length===coords.length&&centres.every(c=>Number.isFinite(c.x)&&Number.isFinite(c.y))?centres:null;
    const resolved=coords.map((c,i)=>{
      const p=exact?.[i]||c;
      const placement=c.placement==='rear'?'rear':c.placement==='front'?'front':p.y<length/2?'front':'rear';
      const wallY=placement==='front'?0:length;
      return {x:p.x,y:p.y,placement,wallX:c.x,onWall:close(c.y,wallY),depth:Math.abs(p.y-wallY)};
    });
    const describe=group=>{
      const list=resolved.filter(c=>c.placement===group);
      if(!list.length)return '';
      const name=group==='front'?'Front':'Rear';
      // For genuinely free/manual positions don't misdescribe a room-width
      // fraction as a wall installation. Show the position and its depth.
      if(list.some(c=>!c.onWall&&c.depth>.5)) {
        return name+' area: '+list.slice().sort((a,b)=>a.x-b.x).map(c=>percent(c.x,width)+' width, '+Math.round(c.depth*100)+' cm from '+group+' wall').join(' / ');
      }
      return name+': '+wallDescription(list,width);
    };
    return [describe('front'),describe('rear')].filter(Boolean).join(' · ');
  }
  // Legacy/incomplete assessment: no claim about coordinates we cannot verify.
  return (label || 'Positions unavailable').replace(/^RP22 [A-Z] · /, '').replace('Front/rear', 'Front and rear')
    .replace(/ · fallback$/, '').replace(/Boundary custom/i, 'Custom positions');
}

// When two cards have the same width description, show only the actual
// depth/height difference if visible in whole centimetres. Keep the ordinary
// width labels concise; do not imply any different acoustic judgement.
export function comparisonPlacementLabels(options,roomDims) {
  const list=(options||[]).filter(Boolean);
  const labels=new Map(list.map(o=>[o.evidenceKey,layoutPlacementLabel(o.familyLabel,o,roomDims)]));
  const groups=new Map();
  for(const o of list) {
    const key=o.quantity+'|'+labels.get(o.evidenceKey);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(o);
  }
  const values=(o,group,axis)=>{
    const c=o.comparisonCentres;
    if(!Array.isArray(c)||c.length!==o.quantity||!c.every(p=>Number.isFinite(p[axis]))) return null;
    return c.filter(p=>p.placement===group).map(p=>Math.round((axis==='y'&&group==='rear'?roomDims.lengthM-p.y:p[axis])*100)).sort((a,b)=>a-b);
  };
  for(const peers of groups.values()) {
    if(peers.length<2 || !roomDims?.lengthM)continue;
    const dimensions=[];
    for(const group of ['front','rear']) for(const axis of ['y','z']) {
      const all=peers.map(o=>values(o,group,axis));
      if(all.every(v=>v?.length) && new Set(all.map(v=>v.join('/'))).size>1) dimensions.push({group,axis});
    }
    for(const o of peers) {
      const details=dimensions.map(({group,axis})=>{
        const v=[...new Set(values(o,group,axis))].join(' / ');
        return (group==='front'?'Front':'Rear')+(axis==='y'?' centre depth ':' centre height ')+v+' cm';
      });
      if(details.length)labels.set(o.evidenceKey,labels.get(o.evidenceKey)+' · '+details.join(' · '));
    }
  }
  return labels;
}

const visibleScore = o => seatLedMeasures(o).filter((_, i) => i !== 4).map(roundDb).join('|');

// Existing Stage 1 acoustic ranking, evaluated by evidence identity rather than
// quantity (the starting design and an alternative can both use two subs).
// Qualifying evidence takes precedence. No cost/quantity preference is used.
// Equal displayed evidence shares a distinction. The ranking is explicitly
// selection-stage only; it does not certify finished cinema performance.
export function bestAcousticLayoutKeys(options) {
  const list = (options || []).filter(Boolean);
  if (list.length < 2 || list.some(o => !o.ready || presentationStateOf(o) === 'unable' ||
    o.primaryCancellations === null || !bestAvailableScore(o.recommendation?.evidence))) return [];
  const ranked = orderPreliminaryLayouts(list);
  const preferred = ranked[0];
  return ranked.filter(option => visibleScore(option) === visibleScore(preferred) && comparableCancellations(option, preferred))
    .map(option => option.evidenceKey);
}

// Compatibility for isolated consumers; the rendered comparison computes the
// complete card set once so all endorsement outlines share the same evidence.
export function buildLayoutCardCopy(option, options, preferredKey, assessmentReady, responsePreview = null) {
  const previews = new Map(option && responsePreview ? [[option.evidenceKey,responsePreview]] : []);
  return buildCommercialPlacementAdvice(options, assessmentReady, previews).cards.get(option?.evidenceKey) || {};
}
