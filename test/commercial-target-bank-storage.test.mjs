import test from "node:test";
import assert from "node:assert/strict";
import { encodeTargetBank, decodeTargetBank } from "../src/components/room/bass/targetBankStorage.js";

const layout = {baseDesignFingerprint:"cal:v8:design",metricSchemaVersion:3,fingerprintDigests:{a:"f"}};
const targets = Object.fromEntries(Array.from({length:8},(_,i)=>{
  const name=(i<4?"minimum":"recommended")+"-L"+(i%4+1);
  const curve=Array.from({length:360},(_,n)=>({frequency:n+15,spl:Math.sin(n+i)*14+105}));
  return [name,{job:{resultFingerprint:"cal:v8:"+i},graphPayload:{
    postEqRspCurve:curve,postEqPerSeatCurves:Array.from({length:10},(_,s)=>({seatId:"Siège "+s,responseData:curve}))
  },bassResult:{EQPrediction:{postEqRspCurve:curve}},limited:i===7}];
}));
const original={...layout,targets};
test("every sample, seat, result and objective is identical after a stored eight-target round trip",async()=>{
  const compact=await encodeTargetBank(original);
  assert.ok(compact.packing);
  assert.ok(compact.chunks.length > 1 && compact.chunks.every(c=>c.length<=32768));
  const restored=await decodeTargetBank(JSON.parse(JSON.stringify(compact)));
  assert.deepEqual(restored,original);
  assert.ok(JSON.stringify(compact).length < JSON.stringify(original).length);
});
test("legacy reads and single-target seeds stay intact",async()=>{
  const seed={...layout,targets:{one:targets["minimum-L1"]}};
  assert.equal(await encodeTargetBank(seed),seed);
  assert.equal(await decodeTargetBank(original),original);
});
test("damaged, incomplete or foreign envelopes restore no targets",async()=>{
  const value=await encodeTargetBank(original);
  for (const diff of [{chunks:value.chunks.slice(0,-1)},{chunks:["bad"]},{chunks:[...value.chunks].reverse()},{packing:"other"},{baseDesignFingerprint:"other"},
        {count:7},{length:value.length-1},{length:1e9},{metricSchemaVersion:4}])
    assert.equal(await decodeTargetBank({...value,...diff}),null);
});
