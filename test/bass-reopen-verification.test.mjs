import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source=fs.readFileSync('src/components/engineering/versionedEngineeringAuthority.js','utf8')
  .replace(/^import[\s\S]*?;\n/gm,'').replace(/export /g,'');
function fixture(replies) {
  const f={calls:0, now:100, context:{identity:'a'}, shared:false};
  const invoke=async()=>{const v=replies[f.calls++];if(v instanceof Error)throw v;return {data:v}};
  const api=new Function('base44','getSharedReadContext','isSharedProject','Date','setTimeout',
    source+';return {fetchDurablePublication,invalidateDurablePublicationRead}')(
    {functions:{invoke}},()=>f.context,()=>f.shared,{now:()=>f.now},fn=>{f.beforeRetry?.();fn()});
  f.read=opts=>api.fetchDurablePublication('p','v',opts);
  f.reset=()=>api.invalidateDurablePublicationRead('p','v');
  return f;
}
const err=status=>Object.assign(new Error('unavailable'),{response:{status}});
const saved={status:'published',publication:{engineering_fingerprint:'eng:ok'}};
test('concurrent panels share a single recovery and retain success',async()=>{
 const f=fixture([err(503),saved]);const a=f.read(),b=f.read();
 assert.equal(a,b);assert.equal((await a).status,'published');await f.read();assert.equal(f.calls,2);
});
test('a later visit can recover after two failed reads without polling',async()=>{
 const f=fixture([new TypeError('Failed to fetch'),err(502),saved]);
 assert.equal((await f.read()).readState,'failed');await f.read();assert.equal(f.calls,2);
 f.now+=10001;assert.equal((await f.read()).status,'published');assert.equal(f.calls,3);
});
for (const s of [400,401,403,404,409,429]) test('no immediate retry for '+s,async()=>{
 const f=fixture([err(s),saved]);assert.equal((await f.read()).httpStatus,s);
 await f.read();assert.equal(f.calls,1);
});
for (const opts of [{force:true},{engineeringFingerprint:'old'}]) test('single read for '+JSON.stringify(opts),async()=>{
 const f=fixture([err(503)]);assert.equal((await f.read(opts)).readState,'failed');assert.equal(f.calls,1);
});
for (const change of [f=>f.reset(),f=>f.context={identity:'b'},f=>f.shared=true,f=>f.context={identity:'a'}])
test('cancel stale retry '+change,async()=>{
 const f=fixture([err(503),saved]);f.shared=String(change).includes("identity:'a'");
 f.beforeRetry=()=>change(f);assert.equal((await f.read()).readState,'failed');assert.equal(f.calls,1);
});
