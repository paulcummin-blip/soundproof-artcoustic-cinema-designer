import { GUIDE_SEVERE_SCORE } from './guideCancellation';
import { guideInk } from './guideAssessment';

// GRAPH-04. Blend display ink over a neighbourhood in room space, so the
// shape of a grid cell is not imprinted on a contour. Use the final grid's
// spacing even for intermediate passes. No listener or acoustic input changes.
function kernels(count, intervals, metres) {
  const finalIntervals=metres>0 ? 4*Math.min(14,Math.ceil(metres/0.8)) : intervals;
  const sigma=Math.max(0.54,0.86*intervals/finalIntervals);
  const radius=Math.ceil(3.5*sigma);
  return Array.from({length:count},(_,i)=>{
    const centre=i*intervals/Math.max(1,count-1);
    const start=Math.max(0,Math.ceil(centre-radius));
    const end=Math.min(intervals,Math.floor(centre+radius));
    const weights=new Float64Array(end-start+1);
    let total=0;
    for(let k=start;k<=end;k++){
      const w=Math.exp(-0.5*((k-centre)/sigma)**2);
      weights[k-start]=w;
      total+=w;
    }
    for(let k=0;k<weights.length;k++) weights[k]/=total;
    return {start,weights};
  });
}

export function paintGuide(field,ctx,w,h) {
  const {nx,ny,values,width,length}=field;
  const ink=new Float64Array(values.length*5);
  for(let i=0;i<values.length;i++){
    const [r,g,b,a]=guideInk(values[i]),p=i*5;
    ink[p]=r*a; ink[p+1]=g*a; ink[p+2]=b*a;
    ink[p+3]=a; ink[p+4]=a*a;
  }
  const xAxis=kernels(w,nx,width),yAxis=kernels(h,ny,length);
  const rows=new Float64Array(w*(ny+1)*5);
  for(let j=0;j<=ny;j++)for(let x=0;x<w;x++){
    const {start,weights}=xAxis[x],out=(j*w+x)*5;
    let src=(j*(nx+1)+start)*5;
    for(let k=0;k<weights.length;k++,src+=5)
      for(let c=0;c<5;c++)rows[out+c]+=weights[k]*ink[src+c];
  }
  const image=ctx.createImageData(w,h),data=image.data;
  const line=new Float64Array(w*5);
  for(let y=0;y<h;y++){
    const {start,weights}=yAxis[y];
    line.fill(0);
    for(let k=0;k<weights.length;k++){
      const origin=(start+k)*line.length;
      for(let n=0;n<line.length;n++)line[n]+=weights[k]*rows[origin+n];
    }
    for(let x=0;x<w;x++){
      const i=x*5,p=(y*w+x)*4,a=line[i+3];
      // A small contrast lift near strong centres. The local second moment
      // bounds the result by the darkest nearby ink. Flat areas stay exact.
      data[p+3]=a+0.65*Math.max(0,line[i+4]-a*a)/255;
      for(let c=0;c<3;c++)data[p+c]=data[p+3]?line[i+c]/a:255;
    }
  }
  // Preserve an isolated significant cancellation as a small, rounded
  // dark centre. A single high sample would otherwise fade to pale pink.
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const n=j*(nx+1)+i;
    if(values[n]<GUIDE_SEVERE_SCORE)continue;
    let isolated=true;
    for(let v=Math.max(0,j-1);v<=Math.min(ny,j+1);v++)
      for(let u=Math.max(0,i-1);u<=Math.min(nx,i+1);u++)
        if((u!==i||v!==j)&&values[v*(nx+1)+u]>=GUIDE_SEVERE_SCORE)isolated=false;
    if(!isolated)continue;
    const sx=(w-1)/nx,sy=(h-1)/ny,cx=i*sx,cy=j*sy;
    const a=ink[n*5+3];
    for(let y=Math.max(0,Math.ceil(cy-sy));y<=Math.min(h-1,cy+sy);y++)
      for(let x=Math.max(0,Math.ceil(cx-sx));x<=Math.min(w-1,cx+sx);x++){
        const d=((x-cx)/(sx||1))**2+((y-cy)/(sy||1))**2;
        if(d>=1)continue;
        const t=(1-d)**3,p=(y*w+x)*4;
        for(let c=0;c<3;c++)data[p+c]+=t*(ink[n*5+c]/a-data[p+c]);
        data[p+3]+=t*(a-data[p+3]);
      }
  }
  ctx.putImageData(image,0,0);
}
