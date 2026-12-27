import assert from 'node:assert/strict';
import {fixture} from './compare.mjs';
import {roomModeField,paintModeField} from '../../src/components/room/rv/render/roomModeField.js';
for (let n=1;n<=6;n++){
  const {room:{widthM:w,lengthM:l,heightM:h},seats}=fixture(n,'eight');
  for (const range of ['focus','standard','schroeder']){
    const field=roomModeField(w,l,h,range);
    assert.equal(field.high,range==='focus'?60:range==='standard'?120:2000*Math.sqrt(.4/(w*l*h)));
    const W=Math.round(w*100), H=Math.round(l*100);
    let pixels;
    paintModeField(field,{createImageData:()=>({data:new Uint8ClampedArray(W*H*4)}),putImageData:image=>pixels=image.data},W,H);
    let reds=0,greens=0;
    for(let j=0;j<H;j+=7) for(let i=0;i<W;i+=11){
      const x=(i+.5)*w/W,y=(j+.5)*l/H;
      const red=field.red(x,y);
      assert.equal(red,field.red(w-x,l-y));
      const g=pixels[(j*W+i)*4+1];
      if(red){assert.ok(g<=155);reds++}else{assert.ok(g>=154);greens++}
    }
    assert(reds && greens);
    const alerts=seats.slice(1).map(s=>Number(field.red(s.x,s.y))).join('');
    console.log(n,range,Math.round(field.high),alerts);
  }
}
assert.equal(roomModeField(4,4.5,2.4).high,120);
assert.equal(roomModeField(4,4.5,0),null);
