import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ELEVATION_ART_AUTHORITY } from '../src/components/report/elevation/elevationArtAuthority.js';
import { BALANCED_ARTWORK_TREATMENT, analyseArtwork, treatArtwork, printedDarkness, whiteAreas } from '../src/components/report/elevation/artworkTreatment.js';
import { usesBalancedArtwork, knockoutArtwork, artworkVisibleCrop, artworkView, balancedArtworkPixels } from '../src/components/report/elevation/balancedArtwork.js';
import { TREATMENTS } from '../src/components/dev/elevationProof/artworkTreatments.js';

test('D is the exact approved treatment and only affected catalogue raster faces opt in', () => {
  assert.equal(TREATMENTS.D,BALANCED_ARTWORK_TREATMENT);
  assert.equal(BALANCED_ARTWORK_TREATMENT.lineMm,0.10);
  assert.equal(BALANCED_ARTWORK_TREATMENT.gapShare,0.35);
  assert.deepEqual(BALANCED_ARTWORK_TREATMENT.contrast,{from:0.04,to:0.55});
  assert.deepEqual(Object.keys(ELEVATION_ART_AUTHORITY).filter(usesBalancedArtwork).sort(),
    ['q43','q45','q63','q85','evolve_2_1','evolve_3_1','evolve_4_2','evolve_6_3','evolve_8_4'].sort());
  for(const key of ['evolve_1_1','c1','c41','c41_1222','multi65','sub3-12',null,'unknown']) assert.equal(usesBalancedArtwork(key),false);
});

test('Q8-5 visible source retains its outer lines, even in a non-stretched rotated viewport', () => {
  const {native,box}=ELEVATION_ART_AUTHORITY.q85;
  assert.deepEqual(native,{width:859,height:1024});
  assert.deepEqual(box,{x:37,y:34,width:783,height:960});
  const crop=artworkVisibleCrop(box,native,500,600);
  assert.deepEqual(crop,{x:28,y:34,width:801,height:960});
  const viewport={getAttribute:k=>({width:'500',height:'600'}[k]),parentNode:{getScreenCTM:()=>({a:0,b:0.1})}};
  const page={getBoundingClientRect:()=>({width:744,height:1092})};
  const view=artworkView({ownerSVGElement:viewport},'q85',page,{widthMm:186,heightMm:273});
  assert.deepEqual(view.crop,crop);
  assert.ok(Math.abs(view.mmPerPx-(600/960)*0.1*0.25)<1e-12);
});

test('D adds ink exactly as the comparison does, without modifying original pixels, page margin, or driver gaps', () => {
  const native={width:100,height:100},crop={x:8,y:8,width:84,height:84};
  const source=new Uint8ClampedArray(native.width*native.height*4).fill(255);
  const line=(x,y,w,h,v)=>{for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++){
    const n=(j*native.width+i)*4;source[n]=source[n+1]=source[n+2]=v;
  }};
  line(8,8,84,2,75);line(8,90,84,2,75);line(8,8,2,84,75);line(90,8,2,84,75);
  line(40,8,2,84,100);line(55,20,1,60,120);line(59,20,1,60,120);
  const bytes=source.slice(),original=knockoutArtwork(source);
  const analysis=analyseArtwork(original,native.width,crop);
  const before=printedDarkness(original,native.width,crop);
  for(const scale of [0.004,0.0125,0.05,0.2]){
    const actual=balancedArtworkPixels(original,native,crop,scale);
    assert.deepEqual(actual,treatArtwork(original,native.width,analysis,TREATMENTS.D,scale));
    const after=printedDarkness(actual,native.width,crop);
    assert.ok(after.reduce((a,b)=>a+b,0)>=before.reduce((a,b)=>a+b,0));
    assert.equal(whiteAreas(after,crop.width,analysis.lineDarkness),whiteAreas(before,crop.width,analysis.lineDarkness));
    for(let y=0;y<native.height;y++)for(let x=0;x<native.width;x++){
      if(x>=crop.x&&x<crop.x+crop.width&&y>=crop.y&&y<crop.y+crop.height)continue;
      const i=(y*native.width+x)*4;
      assert.deepEqual(actual.subarray(i,i+4),original.subarray(i,i+4));
    }
  }
  assert.deepEqual(source,bytes);
});

test('both PDF paths resolve the approved treatment before artwork preparation', () => {
  const capture=readFileSync('src/components/library/compositionCapture.js','utf8');
  assert.ok(capture.indexOf('prepareBalancedArtworkPages(pages, paper, signal)')<capture.indexOf('prepareElevationDrawings(scope,'));
  const renderer=readFileSync('src/components/report/elevation/ElevationArtworkIcon.jsx','utf8');
  assert.match(renderer,/href=\{treatment.href \|\| href\}/);
  assert.match(renderer,/balanced && !treatment.href/);
});
