import test from 'node:test';
import assert from 'node:assert/strict';
import { paintGuide } from '@/components/room/bass/seatingGuide/guidePaint';
import { guideInk } from '@/components/room/bass/seatingGuide/guideAssessment';

const field = values => ({nx: 2, ny: 2, values: Float64Array.from(values)});
function render(f, w, h) {
  let captured;
  paintGuide(f, {
    createImageData: (width,height) => ({data: new Uint8ClampedArray(width*height*4)}),
    putImageData: image => {captured = image.data;}
  },w,h);
  return (x,y) => Array.from(captured.slice((y*w+x)*4, (y*w+x)*4+4));
}
const onWhite = rgba => rgba.slice(0,3).map(n=>Math.round(255+(n-255)*rgba[3]/255));
test('GRAPH-03 retains original palette at each sample and preserves isolated dark centres', () => {
  const f=field([0,4,8,9,25,5,2,11,30]);
  for(const size of [41,81,161]) {
    const pixel=render(f,size,size), step=(size-1)/2;
    for(let j=0;j<=2;j++)for(let i=0;i<=2;i++) {
      assert.deepEqual(pixel(i*step,j*step),guideInk(f.values[j*3+i]));
    }
  }
});
test('GRAPH-03 fades continuously from white to burgundy across a cell', () => {
  const f=field([0,14,14,0,14,14,0,14,14]), pixel=render(f,81,81);
  const a=onWhite(pixel(0,20)), b=onWhite(pixel(40,20));
  const mid=onWhite(pixel(20,20));
  // A one-channel rounding step is expected when converting 8-bit alpha back to RGB.
  mid.forEach((v,i)=>assert.ok(Math.abs(v-(b[i]+a[i])/2)<=1));
  let prev=a;
  for(let x=1;x<=40;x++) {
    const next=onWhite(pixel(x,20));
    for(let c=0;c<3;c++) {
      assert.ok(next[c]<=prev[c]+1);
      assert.ok(Math.abs(next[c]-prev[c])<=9);
    }
    prev=next;
  }
});
test('GRAPH-03 does not alter scores or mix a severe neighbouring cell into a neutral cell', () => {
  const f=field([0,0,30,0,0,30,0,0,30]), before=structuredClone(f);
  const pixel=render(f,101,101);
  for(let x=0;x<=50;x++)assert.deepEqual(pixel(x,50),[255,255,255,0]);
  assert.deepEqual(f,before);
});
test('GRAPH-03 source-relative transitions are consistent across raster sizes', () => {
  const f=field([0,4,8,9,25,5,2,11,30]), small=render(f,41,61), large=render(f,81,121);
  for(let y=0;y<61;y+=3)for(let x=0;x<41;x+=2)assert.deepEqual(large(x*2,y*2),small(x,y));
});
