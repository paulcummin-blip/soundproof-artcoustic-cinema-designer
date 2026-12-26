import React from 'react';
import RP22GradingPill from '@/components/ui/RP22GradingPill';
import useMeasurementUnit from '@/components/hooks/useMeasurementUnit';
import { formatSeatPillLabel } from '@/components/utils/seatLabel';
import P20SeatBlock from '@/components/room/bass/P20SeatBlock';
import { buildP20BeforeAfter } from '@/components/room/bass/p20SeatPresentation';
import { impactChanges } from './impactChanges';

const PARAM_LABELS = {
  1:  'P1 Nearest Boundary',
  3:  'P3 Screen Speaker Zones',
  4:  'P4 Screen SPL Balance',
  5:  'P5 Surround Gap',
  6:  'P6 Surround Consistency',
  7:  'P7 Front Wide Angle',
  9:  'P9 Overhead Vertical Gap',
  10: 'P10 Overhead SPL Spread',
  11: 'P11 Zone Compliance',
  12: 'P12 Screen SPL Capability',
  13: 'P13 Non-screen SPL',
  15: 'P15 Noise Floor',
  16: 'P16 LCR Off-axis HF',
  17: 'P17 Surround Off-axis HF',
  20: 'P20 Bass Seat Consistency',
  23: 'RP23 Viewing Angle',
};


const line = {display:'flex', alignItems:'center', gap:5, flexWrap:'wrap'};
const row = {borderTop:'1px solid #e6e9e6', paddingTop:7, marginTop:7};
const button = {border:'1px solid #d6ddd8', borderRadius:6, minHeight:44, padding:'5px 10px', cursor:'pointer', fontWeight:600};

function location(motion, fmt) {
  if (!motion) return 'Compared with baseline';
  const {kind, item, projector, element} = motion;
  if (kind === 'projector' && Number.isFinite(projector?.throwDist)) return 'Throw distance · ' + fmt(projector.throwDist);
  if (kind === 'roomElement' && Number.isFinite(element?.distA)) return element.labelA + ' · ' + fmt(element.distA);
  const p = item?.position || item || element?.rectM;
  const name = kind === 'mlpMarker' ? 'RSP' : kind === 'seat' ? formatSeatPillLabel(item?.id) || 'Seat'
    : kind === 'sub' ? 'Subwoofer' : kind === 'roomElement' ? 'Room element' : item?.role || 'Moving';
  return [name, ...['x','y','z'].filter(k=>Number.isFinite(p?.[k])).map(k=>k.toUpperCase()+' '+fmt(p[k]))].join(' · ');
}

function Change({change, count, detail}) {
  const {from,to,delta,was,value,primary,label} = change;
  const colour = delta < 0 ? '#ab3129' : delta > 0 ? '#176044' : '#525c61';
  return <div style={{...line, marginTop:3}}>
    <span style={{fontWeight:primary ? 600 : 400}}>{count > 1 ? count + ' seats' : label}</span>
    {detail && label !== 'Room' && primary && <small>Primary</small>}
    {was && value && was !== value && !(count > 1) && <span>{was} → {value}</span>}
    <span style={{...line,marginLeft:'auto',color:colour,flexWrap:'nowrap'}}>
      {!!delta && <><RP22GradingPill compact level={from}/><b>{delta>0 ? '↗' : '↘'}</b></>}
      <RP22GradingPill compact level={to}/>
    </span>
  </div>;
}

function ResultRow({group, detail, active}) {
  const {n, changes, upper, lower} = group;
  const graded = changes.filter(c=>c.delta);
  const first = changes[0];
  const mixed = graded.some(c=>c.from!==first.from || c.to!==first.to);
  const shown = detail ? (active ? changes.slice(0,3) : changes) : [first];
  return <section style={row}>
    <strong>{PARAM_LABELS[n]}</strong>
    {!detail && mixed
      ? <div style={line}>{upper>0 && <span style={{color:'#176044'}}>↑ {upper} improved</span>}
          {lower>0 && <span style={{color:'#ab3129'}}>↓ {lower} fell</span>}</div>
      : shown.map(c=><Change key={c.id || 'room'} change={c} detail={detail} count={detail ? 1 : graded.length}/>)}
    {detail && changes.length>shown.length && <small>+{changes.length-shown.length} more seats</small>}
  </section>;
}

// The advisory response can move before the approved P20 comparison is available.
function BassPreview({motion}) {
  const curve = motion.bass?.rspCurve;
  const samples = (Array.isArray(curve) ? curve : []).filter(p=>p.frequency>=20 && p.frequency<=200 && Number.isFinite(p.spl));
  if (motion.updating || samples.length<2) return <div style={row}>{motion.updating && !samples.length ? 'Updating bass preview…' : 'Bass grades follow the bass calculation.'}</div>;
  const peak = Math.max(...samples.map(p=>p.spl));
  const points = samples.map(p=>[Math.log10(p.frequency/20)*230,Math.min(47,2+1.5*(peak-p.spl))].join(',')).join(' ');
  return <div style={row}>RSP preview · 20–200 Hz
    <svg viewBox="0 0 230 50" width="100%" height="50" aria-label="Relative bass response preview">
      <polyline points={points} fill="none" stroke="#213428" strokeWidth="1.5"/>
    </svg>
    <small>Bass grades follow the bass calculation.</small>
  </div>;
}

export default function SeatingDragImpactCard({baseline, live, seatingPositions=[], baselineP20Results=[], currentP20Results=[],
  mode='detailed', isPostDrag=false, isActive=false, onAccept, onDismiss, motion, cardTitle}) {
  const {fmtPrecise} = useMeasurementUnit();
  const detail = mode === 'detailed';
  const sub = motion?.kind === 'sub';
  const groups = sub ? [] : impactChanges(baseline,live,seatingPositions,fmtPrecise,isActive);
  const bass = !isActive && baselineP20Results.length && currentP20Results.length
    ? buildP20BeforeAfter(seatingPositions,baselineP20Results,currentP20Results) : null;
  const showBass = bass && (bass.summary.upCount || bass.summary.downCount)
    && [...bass.beforeRows, ...bass.afterRows].every(r => r.seats.every(s => s.level !== '—'));
  const shown = isActive ? groups.slice(0,detail ? 3 : 5) : groups;
  const interactive = isPostDrag && !isActive;
  return <div data-testid="live-impact-card" style={{
    position:'absolute',right:12,top:12,zIndex:40,background:'#fff',color:'#26382e',
    border:'1px solid #dce2dd',borderRadius:10,boxShadow:'0 2px 14px #0002',
    width:detail?320:270,maxWidth:'calc(100% - 24px)',maxHeight:'min(75%, 62vh)',display:'flex',
    flexDirection:'column',padding:12,boxSizing:'border-box',fontSize:12,lineHeight:1.4,
    pointerEvents:interactive?'auto':'none',fontVariantNumeric:'tabular-nums'}}
    onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
    <div style={{...line, justifyContent:'space-between'}}>
      <b style={{textTransform:'uppercase',letterSpacing:1}}>{cardTitle || 'Live Impact'}</b>
      <small>{isActive ? 'Moving' : 'After move'}</small>
    </div>
    <div style={{color:'#525e58',marginTop:2}}>{location(motion,fmtPrecise)}</div>
    <div style={{overflowY:interactive?'auto':'hidden',overscrollBehavior:'contain'}}>
      {sub && <BassPreview motion={motion}/>}
      {shown.map(g=><ResultRow key={g.n} group={g} detail={detail} active={isActive}/>)}
      {shown.length<groups.length && <small>+{groups.length-shown.length} more parameters</small>}
      {!!showBass && <section style={row}><strong>{PARAM_LABELS[20]}</strong>
        <div>{bass.summary.upCount} improved · {bass.summary.downCount} fell</div>
        {detail && <><div>Baseline</div><P20SeatBlock rows={bass.beforeRows} compact/>
          <div>Now</div><P20SeatBlock rows={bass.afterRows} compact/></>}
      </section>}
      {!sub && !groups.length && !showBass && <div style={row}>
        {baseline && live ? 'No grade change' : 'Waiting for comparison'}
      </div>}
    </div>
    {interactive && <div style={{...line,...row}}>
      <button type="button" style={{...button,background:'#213428',color:'#fff',flex:1}} onClick={onAccept}>Accept as Baseline</button>
      <button type="button" style={{...button,background:'#fff'}} onClick={onDismiss}>Dismiss</button>
    </div>}
  </div>;
}
