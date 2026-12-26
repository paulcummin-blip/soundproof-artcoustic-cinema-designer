import {fetchDurablePublication} from '@/components/engineering/versionedEngineeringAuthority';
import {frozenReportAppState} from '@/components/report/frozenReportAppState';
import {buildIsometricSceneData} from '@/components/room/isometric/buildIsometricSceneData';
import {buildPackageRows} from './proposalPackAuthority';
import {diagramIdentity,matchesDiagram,heightLayer} from './cinemaOverview.js';

// Orthographic illustration of the existing isometric scene. Symbols identify
// listening positions and loudspeakers. No new room or equipment coordinates.
function illustration({roomDims, screen, speakers, subwoofers, heads}) {
  const {widthM:w, lengthM:l, heightM:h} = roomDims;
  const seats = heads.filter(s => !s.isRsp);
  if (![w,l,h,screen?.overallWidthM,screen?.overallHeightM].every(n => Number.isFinite(n) && n>0)
      || !seats.length || !speakers.length) return null;
  const canvas=document.createElement('canvas');
  const c=canvas.getContext('2d');
  if (!c) return null;
  const a=.80,b=.60,tilt=.34,zScale=Math.sqrt(1-tilt*tilt);
  const scale=1140/(w*a+l*b);
  const span=scale*((w*b+l*a)*tilt+h*zScale);
  if (!Number.isFinite(span)||span>1900) return null;
  canvas.width=1200;
  canvas.height=Math.ceil(span+60);
  const point=([x,y,z])=>[30+scale*(a*x+b*(l-y)),30+scale*(tilt*(b*x+a*y)+zScale*(h-z))];
  function face(coordinates,fill,ink='#99988e',weight=2) {
    c.beginPath();
    coordinates.map(point).forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    if(fill){c.closePath();c.fillStyle=fill;c.fill();}
    if(ink){c.strokeStyle=ink;c.lineWidth=weight;c.stroke();}
  }
  c.lineJoin='round';
  face([[0,0,0],[w,0,0],[w,l,0],[0,l,0]],'#d2cbc0');
  face([[0,0,0],[w,0,0],[w,0,h],[0,0,h]],'#e0ddd5');
  face([[0,0,0],[0,l,0],[0,l,h],[0,0,h]],'#ebe8e0');
  face([[0,l,h],[w,l,h],[w,0,h]],null,'#b9b3a9');
  face([[w,l,0],[w,l,h]],null,'#b9b3a9');
  const {centreX:x,frontY:y,overallWidthM:sw,frameTopM:t,frameBottomM:bottom}=screen;
  if (![x,y,t,bottom].every(Number.isFinite))return null;
  face([[x-sw/2,y,t],[x+sw/2,y,t],[x+sw/2,y,bottom],[x-sw/2,y,bottom]],'#faf9f4','#373431',9);
  const items=[...speakers,...seats,...subwoofers].sort((u,v)=>b*(u.x-v.x)+a*(u.y-v.y));
  for (const item of items) {
    const {x,y,z,kind}=item;
    if(![x,y,z].every(Number.isFinite))return null;
    const [u,v]=point([x,y,z]);
    if (kind==='head' || item.isOverhead || item.round) {
      c.beginPath();
      c.ellipse(u,v,kind==='head'?9:16,kind==='head'?12:8,0,0,2*Math.PI);
      c.fillStyle=kind==='head'?'#773847':'#213c34';c.fill();
      c.strokeStyle='#faf7f1';c.lineWidth=1.5;c.stroke();continue;
    }
    const sub=kind==='subwoofer';
    const wide=Math.max(sub?19:10,scale*item.widthM/2)/scale;
    const high=Math.max(sub?21:12,scale*item.heightM/2)/scale;
    const depth=Math.max(5,scale*item.depthM/2)/scale;
    const angle=(item.yawDeg||item.rotationDeg||0)*Math.PI/180;
    const vert=(i,j,k)=>[x+wide*i*Math.cos(angle)-depth*j*Math.sin(angle),
      y+wide*i*Math.sin(angle)+depth*j*Math.cos(angle),z+high*k];
    const top=[vert(-1,-1,1),vert(1,-1,1),vert(1,1,1),vert(-1,1,1)];
    const base=[vert(-1,-1,-1),vert(1,-1,-1),vert(1,1,-1),vert(-1,1,-1)];
    for(const i of [0,1,2,3]){
      const j=(i+1)%4;
      face([base[i],base[j],top[j],top[i]],sub?'#373330':'#223a34',null);
    }
    face(top,sub?'#685e54':'#476158',null);
  }
  return canvas.toDataURL('image/png');
}

export async function roomIllustration(proposal) {
  const id = diagramIdentity(proposal);
  if (!id) return null;
  const read = await fetchDurablePublication(id.project,id.version,{engineeringFingerprint:id.fingerprint,joinPending:true});
  if(!matchesDiagram(id,read)) return null;
  const saved=read.publication.report_snapshot;
  const heights=heightLayer(buildPackageRows(proposal.engineering_snapshot));
  const app=frozenReportAppState({overheadGlobalModel:heights.model},read.publication);
  const dim=proposal.engineering_snapshot?.room?.dimensions;
  if(![dim?.width_m,dim?.length_m,dim?.height_m].every(v=>Number(v)>0))return null;
  const stableDimensions={widthM:Number(dim.width_m),lengthM:Number(dim.length_m),heightM:Number(dim.height_m)};
  const scene=buildIsometricSceneData({
    appState:app, stableDimensions, screen:app.screen, placedSpeakers:saved.placedSpeakers,
    seatingPositions:saved.seatingPositions,roomElements:app.roomElements,
    dolbyLayout:app.dolbyLayout,getSpeakerVisibility:app.getSpeakerVisibility,showRspMarker:false
  });
  if (heights.count!==null && scene.speakers.filter(s=>s.isOverhead).length!==heights.count) return null;
  return illustration(scene);
}
