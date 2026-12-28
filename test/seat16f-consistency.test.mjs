import test from 'node:test';
import assert from 'node:assert/strict';
import {listeningArea,compareAreas,placementPreference,PLANNING_SPREAD_DB} from '@/components/room/bass/seatingGuide/discoveryArea';
import {guideColour,assessCurve} from '@/components/room/bass/seatingGuide/guideAssessment';
const plane=(fn,loss=7)=>{const nx=14,ny=18,width=5.5,length=7.2,sampleCount=2,values=new Float64Array((nx+1)*(ny+1)).fill(loss);
return {nx,ny,width,length,values,sampleCount,spectra:Float32Array.from(Array.from(values,(_,i)=>fn(i%(nx+1),Math.floor(i/(nx+1)))).flat())};};
test('consistent but moderately attenuated response is usable; shared peaks do not penalise consistency',()=>{
 const consistent=plane(()=>[90,105]);const zone=listeningArea(consistent);
 assert.ok(zone.area>10);assert.equal(zone.spread,0);
 assert.equal(listeningArea(plane(()=>[90,105],9)).area,0);
 assert.equal(listeningArea({...consistent,spectra:undefined}).area,0);
 const corrupt=plane(()=>[90,NaN]);assert.equal(listeningArea(corrupt).area,0);
});
test('a large loss-free area cannot win when its response differs by frequency and position',()=>{
 const variable=plane((x)=>[90+2*x,105-2*x],0);
 assert.equal(listeningArea(variable).area,0);
 const zone=listeningArea(plane((x)=>[90+.8*x,105-.8*x],0));
 assert.ok(zone.area>0&&zone.spread<=PLANNING_SPREAD_DB+1e-5);
});
test('compare favours established boundary geometry and requires larger gains for unusual layouts',()=>{
 const std={zone:{area:10}},candidate=(area,preference)=>({zone:{area},preference});
 assert.ok(compareAreas(std,candidate(11.2,1)).alternative);
 assert.equal(compareAreas(std,candidate(11.2,2)).alternative,null);
 assert.equal(compareAreas(std,candidate(12.2,3)).alternative,null);
 assert.ok(compareAreas(std,candidate(12.6,3)).alternative);
 const room={widthM:5.5,lengthM:7.2};
 assert.equal(placementPreference([{x:1.3,y:.13,wall:'front'},{x:4.2,y:.13,wall:'front'}],room),1);
 assert.equal(placementPreference([{x:1.3,y:.13,wall:'front'},{x:2,y:7.07,wall:'rear'}],room),2);
 assert.equal(placementPreference([{x:2.75,y:3.6,wall:'interior'}],room),3);
});
test('9 dB ink equals previous severe colour; lower bands stay progressively lighter without changing loss values',()=>{
 const r=guideColour;
 assert.deepEqual(r(3),[246,246,246]);assert.deepEqual(r(9),[181,77,96]);
 assert.ok(r(6)[1]>r(8)[1]&&r(8)[1]>r(9)[1]);
 const curve=Array.from({length:200},(_,i)=>({frequency:15*2**(i/48),spl:90+i/100}));
 const a=assessCurve(curve,100),b=assessCurve(curve,100,true);
 assert.deepEqual({focus:b.focus,standard:b.standard},a);assert.ok(b.focusSamples.length>0);
});
test('fast spatial rectangle sweep agrees with brute force for deterministic synthetic fields',()=>{
 for(let seed=0;seed<8;seed++){
  const pl=plane((x,y)=>[90+.4*x+.5*y+2*Math.sin(seed+x+y),98-.5*x+.4*y],seed%3);
  const {nx,ny,width,length,values,spectra,sampleCount:n}=pl,dx=width/nx,dy=length/ny,S=nx+1;let best=0;
  for(let y=0;y<ny;y++)for(let yy=y+1;yy<=ny;yy++)for(let x=0;x<nx;x++)for(let xx=x+1;xx<=nx;xx++){
   if(x*dx<.6-1e-8||xx*dx>width-.6+1e-8||y*dy<1.2-1e-8||yy*dy>length-.6+1e-8||(xx-x)*dx<2.4-1e-8||(yy-y)*dy<.6-1e-8)continue;
   if((xx-x)*(yy-y)*dx*dy<=best)continue;
   let mi=[Infinity,Infinity],ma=[-Infinity,-Infinity],ok=true;
   for(let j=y;j<=yy;j++)for(let i=x;i<=xx;i++)for(let f=0;f<n;f++){const v=spectra[(j*S+i)*n+f];mi[f]=Math.min(mi[f],v);ma[f]=Math.max(ma[f],v);if(values[j*S+i]>7)ok=false;}
   if(ok&&Math.max(...ma.map((v,f)=>v-mi[f]))<=6+1e-5)best=(xx-x)*(yy-y)*dx*dy;
  }
  assert.ok(Math.abs(best-listeningArea(pl).area)<1e-7);
 }
});
