// Pure SCREEN-01 candidate assessment using the existing screen and RP23 authorities.
import { WIDTH_PRESETS } from "@/components/data/screenSizes";
import { resolveScreenFrameGeometry, screenFrameRoomFit, screenFrameClearances } from "@/components/models/screen/screenFrameGeometry";
import { applyManualOverrideToScreen, computeManualDimensions, TV_PRESET_DIAGONAL_INCHES, TV_PRESET_KEY_TO_INCHES } from "@/components/models/screen/resolveEffectiveScreen";
import { isTvDisplay, savedDiagonalInches } from "@/components/models/screen/displayTypeAuthority";
import { rp23DisplayAngleDeg, rp23LevelForAngleDeg } from "@/components/utils/viewingAngleUtils";
import { resolveSeatPriority } from "@/components/utils/seatPriorityAuthority";

export function screenViewingRows(seats = []) {
  const map = new Map();
  for (const s of seats) {
    const rowNumber = Number(s?.rowNumber), y = Number(s?.y), x = Number(s?.x);
    if (!Number.isFinite(rowNumber) || rowNumber < 1 || !Number.isFinite(y)) continue;
    if (!map.has(rowNumber)) map.set(rowNumber, []);
    map.get(rowNumber).push({ ...s, x: Number.isFinite(x) ? x : Infinity, y, z: Number.isFinite(Number(s.z)) ? Number(s.z) : 1.2 });
  }
  return [...map].sort(([a],[b]) => a-b).map(([rowNumber, seats]) => {
    const sorted = seats.slice().sort((a,b) => a.x-b.x);
    return { rowNumber, centreSeat: sorted[Math.floor(sorted.length/2)], rowCentreY: seats.reduce((sum,s)=>sum+s.y,0)/seats.length,
      rowEarHeight: seats.reduce((sum,s)=>sum+s.z,0)/seats.length,
      primaryCount: seats.filter(s=>resolveSeatPriority(s)==="primary").length, seatCount: seats.length };
  });
}

// Exactly the existing Screen Setup Live Metrics calculation, shared by the
// live panel and speculative candidates; no new RP23 grading convention.
export function screenViewingMetrics(rows, planeM, dimensions) {
  const evaluated = rows.map(row => {
    const sourceSeatY = Number(row.centreSeat?.y);
    const sourceSeatZ = Number.isFinite(Number(row.centreSeat?.z)) ? Number(row.centreSeat.z) : 1.2;
    const viewingDistance = Math.max(0, sourceSeatY - planeM);
    if (!Number.isFinite(sourceSeatY) || !Number.isFinite(viewingDistance) || viewingDistance <= .10) {
      return { ...row, sourceSeatY, sourceSeatZ, viewingDistance, rawHorizontalAngle:0, rawVerticalAngle:0, displayHorizontal:null, displayVertical:null, level:null, valid:false };
    }
    const rawHorizontalAngle = 2*Math.atan((dimensions.widthM/2)/viewingDistance)*180/Math.PI;
    const rawVerticalAngle = 2*Math.atan((dimensions.heightM/2)/viewingDistance)*180/Math.PI;
    return { ...row, sourceSeatY, sourceSeatZ, viewingDistance, rawHorizontalAngle, rawVerticalAngle,
      displayHorizontal:rp23DisplayAngleDeg(rawHorizontalAngle), displayVertical:Math.round(rawVerticalAngle),
      level:rp23LevelForAngleDeg(rawHorizontalAngle), valid:true };
  });
  return { rows:evaluated, valid:evaluated.some(r=>r.valid) };
}

const grade = row => Number(row.level?.slice(1)) || 0;
const mean = values => values.reduce((a,b)=>a+b,0)/values.length;
const TV_WIDTH_MM = {tv65:1411,tv77:1711,tv83:1872,tv100:2230};
const widthM = inches => Number(inches)*.0254;
const uniqueDimensions = (a,b) => Math.abs(a.frame.viewableWidthM-b.frame.viewableWidthM)<.001 && Math.abs(a.frame.viewableHeightM-b.frame.viewableHeightM)<.001;

function candidateScreens(screen, frame) {
  const manual = screen.manualSize?.enabled, tv = isTvDisplay(screen);
  if (manual && !computeManualDimensions(screen.manualSize)) return [];
  const ratio = frame.viewableWidthM/frame.viewableHeightM;
  if (!Number.isFinite(ratio) || ratio<=0) return [];
  if (tv && Math.abs(ratio-16/9)>.001) return []; // Only the existing 16:9 TV catalogue.
  const entries = tv ? Object.entries(TV_PRESET_KEY_TO_INCHES).map(([key,inches])=>({key,inches,diagonal:TV_PRESET_DIAGONAL_INCHES[key]})) : WIDTH_PRESETS.map(inches=>({inches:Number(inches)}));
  return entries.map(({key,inches,diagonal})=>{
    if (manual) {
      const manualSize = screen.manualSize.mode==="diagonal"
        ? {...screen.manualSize, diagonalInches: tv ? diagonal : inches*Math.hypot(1,1/ratio)}
        : {...screen.manualSize, widthM:tv?widthM(diagonal)/Math.hypot(1,1/ratio):widthM(inches), heightM:(tv?widthM(diagonal)/Math.hypot(1,1/ratio):widthM(inches))/ratio};
      // Existing manual override stays enabled; preserve explicit aspect and type.
      return applyManualOverrideToScreen(screen,{...screen,manualSize});
    }
    return {...screen, visibleWidthInches:inches, ...(tv?{tvPresetKey:key,tvWidthMm:TV_WIDTH_MM[key]}:{})};
  });
}
function evaluate(screen, rows, planeM, room, current) {
  const frame=resolveScreenFrameGeometry(screen);
  const width=Number(room?.width_m??room?.width??room?.widthM), height=Number(room?.height_m??room?.height??room?.heightM);
  const fits=Number.isFinite(width)&&width>0&&Number.isFinite(height)&&height>0&&frame.overallWidthM<=width+1e-9&&screenFrameRoomFit(frame,height).fits;
  const metrics=screenViewingMetrics(rows,planeM,{widthM:frame.viewableWidthM,heightM:frame.viewableHeightM});
  const levels=metrics.rows.map(grade);
  const center=rows.length%2 ? rows[Math.floor(rows.length/2)].rowCentreY : mean([rows[rows.length/2-1].rowCentreY,rows[rows.length/2].rowCentreY]);
  const referenceAngle=2*Math.atan(frame.viewableWidthM/2/(center-planeM))*180/Math.PI;
  const inches=frame.viewableWidthM/.0254;
  const tv=isTvDisplay(screen);
  return {screen,frame,clearances:screenFrameClearances(frame,width,height),rows:metrics.rows,levels,fits,current,referenceAngle,targetDelta:Math.abs(referenceAngle-57.5),
    label:tv ? Math.round(savedDiagonalInches(screen))+'″ TV' : Number(inches.toFixed(1))+'″',
    widthInches:inches,valid:metrics.rows.every(r=>r.valid)&&Number.isFinite(referenceAngle)&&center>planeM};
}

function score(candidate, priorityIndexes) {
  const grades=candidate.levels, p=priorityIndexes.map(i=>grades[i]);
  // First protect the overall floor (including low grades), then primary rows,
  // then the number of L4 results, followed by the practical midpoint target.
  return [Math.min(...grades),-grades.filter(g=>g<=2).length,-grades.filter(g=>g<=1).length,
    Math.min(...p), grades.filter(g=>g===4).length, p.filter(g=>g===4).length,
    p.reduce((a,b)=>a+b,0),grades.reduce((a,b)=>a+b,0),-candidate.targetDelta];
}
function compare(a,b,indexes) {
  const aa=score(a,indexes),bb=score(b,indexes);
  for(let i=0;i<aa.length;i++) if(Math.abs(aa[i]-bb[i])>1e-9) return bb[i]-aa[i];
  return Number(b.current)-Number(a.current)||a.widthInches-b.widthInches;
}
const dominates=(a,b)=>a.levels.every((l,i)=>l>=b.levels[i])&&a.levels.some((l,i)=>l>b.levels[i]);

export function suggestScreenSizes({screen,rows,planeM,room}) {
  if (!screen || !rows?.length || !Number.isFinite(planeM)) return null;
  const current=evaluate(screen,rows,planeM,room,true);
  if(!current.valid) return null;
  const primaryCount=rows.reduce((n,r)=>n+r.primaryCount,0), seatCount=rows.reduce((n,r)=>n+r.seatCount,0);
  const priorityIndexes=primaryCount>0&&primaryCount<seatCount
    ? rows.map((r,i)=>r.primaryCount?i:-1).filter(i=>i>=0)
    : rows.map((_,i)=>i).slice(0,Math.max(1,rows.length<=2?rows.length:rows.length-1));
  const candidates=[current];
  for (const s of candidateScreens(screen,current.frame)) {
    const c=evaluate(s,rows,planeM,room,false);
    if(c.fits&&c.valid&&!candidates.some(x=>uniqueDimensions(x,c))) candidates.push(c);
  }
  const viable=candidates.filter(c=>c.fits&&c.valid).sort((a,b)=>compare(a,b,priorityIndexes));
  if(!viable.length) return {current,options:[]};
  const best=viable[0];
  // Equivalent level vectors are reduced to their best 57.5° representative.
  // Never show a dominated option, or a lower performance floor when a higher
  // one is possible; distinct trade-offs at the same floor remain available.
  const profiles=new Set();
  const alternatives=viable.filter(c=>{
    if(Math.min(...c.levels)!==Math.min(...best.levels)||viable.some(other=>dominates(other,c))) return false;
    const key=c.levels.join(',');
    if(profiles.has(key))return false;
    profiles.add(key);return true;
  }).slice(0,3);
  const competitive=current.fits && alternatives.some(c=>c.levels.join(',')===current.levels.join(','));
  const options=alternatives.slice(0,competitive&&!alternatives.includes(current)?2:3);
  return {current,options,competitive,optimal:best.current};
}
