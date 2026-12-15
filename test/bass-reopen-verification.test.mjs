import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source=fs.readFileSync('src/components/engineering/versionedEngineeringAuthority.js','utf8')
  .replace(/^import[\s\S]*?;\n/gm,'').replace(/export /g,'');
function fixture(replies) {
  const f={calls:0, now:100, context:{identity:'a'}, shared:false};
  const invoke=async()=>{const v=replies[f.calls++];if(v instanceof Error)throw v;return {data:v}};
  const api=new Function('base44','getSharedReadContext','isSharedProject','Date','setTimeout',
    source+';return {fetchDurablePublication,invalidateDurablePublicationRead,subscribeDurablePublication}')(
    {functions:{invoke}},()=>f.context,()=>f.shared,{now:()=>f.now},fn=>{f.beforeRetry?.();fn()});
  f.read=opts=>api.fetchDurablePublication('p','v',opts);
  f.subscribe=fn=>api.subscribeDurablePublication("p","v",fn);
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

import React from 'react';
import { transformSync } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
const jsx=fs.readFileSync('src/components/room/bass/bda/BassAuthorityStateBar.jsx','utf8').replace(/^import.*$/gm,'');
const bar=new Function('React','BASS_AUTHORITY_STATE','module',transformSync(jsx,{loader:'jsx',format:'cjs'}).code+';return module.exports.default')(React,{}, {exports:{}});
test('quiet verification has one passive action and no technical banner',()=>{
 const state={code:'read_unavailable',quietVerification:true,label:'We couldn’t confirm these bass results.',actionLabel:'Try again'};
 let args;
 const el=bar({state,onPrimaryAction:(...a)=>{args=a}});
 const html=renderToStaticMarkup(el);
 assert.match(html,/role="status"/);assert.match(html,/Try again/);assert.doesNotMatch(html,/uppercase|verification unavailable/i);
 el.props.children[1].props.onClick();assert.deepEqual(args,[{passive:true,verifyOnly:true}]);
 assert.doesNotMatch(renderToStaticMarkup(bar({state})),/button/);
 bar({state:{...state,retryAssessment:true},onPrimaryAction:(...a)=>{args=a}}).props.children[1].props.onClick();
 assert.deepEqual(args,[]);
});
test('successful recheck wakes both readers once without more requests',async()=>{
 const f=fixture([err(503),err(503),saved]);let n=0;
 f.subscribe(()=>{n++;f.read()});f.subscribe(()=>{n++;f.read()});
 await f.read();assert.equal(n,0);await f.read({force:true});assert.equal(n,2);assert.equal(f.calls,3);
});

test('an identified upstream 429 behind a 503 never triggers the transient retry',async()=>{
 const limited=err(503);limited.response.data={upstream_status:429,stage:'shared_access'};
 const f=fixture([limited,saved]);
 const result=await f.read();
 assert.equal(result.httpStatus,503);assert.equal(result.upstreamStatus,429);
 assert.equal(result.stage,'shared_access');f.now+=10001;await f.read();assert.equal(f.calls,1);
 f.now+=50000;assert.equal((await f.read()).status,'published');assert.equal(f.calls,2);
});
test('an incomplete response cannot masquerade as a project with no prior evidence',async()=>{
 const f=fixture([{},saved]);assert.equal((await f.read()).readState,'failed');assert.equal(f.calls,1);
});
test('temporary interruption is marked recovered, stale evidence still remains stale',async()=>{
 const f=fixture([err(503),{status:'stale',evidence_state:'design_changed',publication:null}]);
 const result=await f.read();assert.equal(result.recovered,true);assert.equal(result.status,'stale');
 assert.equal(result.evidenceState,'design_changed');assert.equal(result.publication,null);
});
