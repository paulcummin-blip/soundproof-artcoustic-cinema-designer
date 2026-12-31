import { paintGuide } from './guidePaint';
import { guideInk } from './guideAssessment';
import { GUIDE_SEVERE_SCORE } from './guideCancellation';
import { heightSelection } from './heightAwareGuide';

// Cache softened plane rasters by immutable field identity and display size.
// Horizontal motion only recomposes cached ink, never recalculates a plane.
const rasters=new WeakMap();
function raster(field,w,h) {
  const saved=rasters.get(field);
  if(saved?.w===w&&saved?.h===h)return saved.data;
  let data;
  paintGuide(field,{
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:image=>{data=image.data;},
  },w,h);
  rasters.set(field,{w,h,data});
  return data;
}
const severeAlpha=guideInk(GUIDE_SEVERE_SCORE)[3];
export function guidePixelSignificant(data,i) {return data[i+3]>=severeAlpha;}

export function paintHeightAwareGuide(field,ctx,w,h) {
  if(!field.planes)return paintGuide(field,ctx,w,h);
  const {planes,regions,seats,width,length}=field;
  const image=ctx.createImageData(w,h),data=image.data;
  const byZ=new Map(planes.map(({z,field:f})=>[z,raster(f,w,h)]));
  const copy=(p,selection)=>{
    const a=byZ.get(selection.z), b=byZ.get(selection.other), t=selection.blend;
    if(!b||!t){for(let c=0;c<4;c++)data[p+c]=a[p+c];return;}
    const alpha=(1-t)*a[p+3]+t*b[p+3];
    for(let c=0;c<3;c++)data[p+c]=alpha?((1-t)*a[p+c]*a[p+3]+t*b[p+c]*b[p+3])/alpha:255;
    data[p+3]=alpha;
  };
  if(planes.length===1)data.set(byZ.values().next().value);
  else for(let y=0;y<h;y++){
    const ym=y*length/Math.max(1,h-1);
    if(regions.straight){
      const s=heightSelection(regions,0,ym),start=y*w*4;
      if(!s.blend)data.set(byZ.get(s.z).subarray(start,start+w*4),start);
      else for(let x=0;x<w;x++)copy(start+x*4,s);
    } else for(let x=0;x<w;x++)copy((y*w+x)*4,heightSelection(regions,x*width/Math.max(1,w-1),ym));
  }
  // A sampled/smoothed field can miss an exact listener between grid nodes.
  // Refine just that local field using the existing exact, current XYZ score,
  // without painting a seat symbol, altering the acoustic score, or filling
  // the room with the worst result. Rounded fade over one final grid spacing.
  const intervals=m=>4*Math.min(14,Math.ceil(m/0.8));
  const rx=Math.max(1,(w-1)/intervals(width)),ry=Math.max(1,(h-1)/intervals(length));
  const refinements=[];
  for(const seat of seats){
    if(!Number.isFinite(seat.score)||seat.x<0||seat.x>width||seat.y<0||seat.y>length)continue;
    const cx=Math.round(seat.x/width*(w-1)),cy=Math.round(seat.y/length*(h-1)),i=(cy*w+cx)*4;
    if(guidePixelSignificant(data,i)===(seat.score>=GUIDE_SEVERE_SCORE))continue;
    refinements.push({seat,cx,cy,ink:guideInk(seat.score)});
  }
  for(const {seat,cx,cy,ink} of refinements){
    for(let y=Math.max(0,Math.ceil(cy-ry));y<=Math.min(h-1,cy+ry);y++)
      for(let x=Math.max(0,Math.ceil(cx-rx));x<=Math.min(w-1,cx+rx);x++){
        const d=((x-cx)/rx)**2+((y-cy)/ry)**2;
        if(d>=1||heightSelection(regions,x*width/Math.max(1,w-1),y*length/Math.max(1,h-1)).z!==seat.z)continue;
        const p=(y*w+x)*4,t=(1-d)**3;
        for(let c=0;c<4;c++)data[p+c]+=t*(ink[c]-data[p+c]);
      }
  }
  // Centre pixels remain authoritative even if nearby refinements overlap.
  for(const seat of seats){
    if(!Number.isFinite(seat.score)||seat.x<0||seat.x>width||seat.y<0||seat.y>length)continue;
    const x=Math.round(seat.x/width*(w-1)),y=Math.round(seat.y/length*(h-1)),p=(y*w+x)*4;
    if(guidePixelSignificant(data,p)!==(seat.score>=GUIDE_SEVERE_SCORE))data.set(guideInk(seat.score),p);
  }
  ctx.putImageData(image,0,0);
}
