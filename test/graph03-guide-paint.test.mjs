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
// GRAPH-04 supersedes the former single-cell boundary and per-node equality.
// Verify the same underlying field, palette, significant centres and scale.
test('GRAPH-04 keeps the original palette for every uniform field',()=>{
  for(const score of [0,4,5,8,9,14,30]){
    const pixel=render(field(Array(9).fill(score)),41,41);
    for(const [x,y] of [[0,0],[7,14],[20,20],[40,40]])assert.deepEqual(pixel(x,y),guideInk(score));
  }
});
test('GRAPH-04 keeps an isolated severe centre dark with a rounded fade',()=>{
  const f={nx:8,ny:8,values:new Float64Array(81)};f.values[40]=21;
  const pixel=render(f,161,161);
  assert.deepEqual(pixel(80,80),guideInk(21));
  assert.ok(pixel(80,80)[3]>pixel(90,80)[3]);
  assert.ok(Math.abs(pixel(90,80)[3]-pixel(86,88)[3])<=1);
  assert.ok(pixel(90,80)[3]>pixel(100,80)[3]);
  assert.deepEqual(pixel(0,0),[255,255,255,0]);
});
test('GRAPH-04 fades across sample boundaries without changing any scores',()=>{
  const f={nx:12,ny:8,values:Float64Array.from({length:117},(_,i)=>i%13>=6?15:0)};
  const before=structuredClone(f),pixel=render(f,241,161);
  assert.deepEqual(f,before);
  assert.deepEqual(pixel(0,80),guideInk(0));
  assert.deepEqual(pixel(240,80),guideInk(15));
  assert.ok(pixel(80,80)[3]>0);
  for(let x=1;x<=240;x++){
    const diff=pixel(x,80)[3]-pixel(x-1,80)[3];
    assert.ok(diff>=0 && diff<=7);
  }
});
test('GRAPH-04 source-relative transitions are consistent across raster sizes', () => {
  const f=field([0,4,8,9,25,5,2,11,30]), small=render(f,41,61), large=render(f,81,121);
  for(let y=0;y<61;y+=3)for(let x=0;x<41;x+=2)assert.deepEqual(large(x*2,y*2),small(x,y));
});
