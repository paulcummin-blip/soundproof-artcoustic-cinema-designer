import {test} from 'node:test';
import assert from 'node:assert/strict';
import {packPlacement} from '../shared/placementPacking.js';
import {unpackPlacement} from '../base44/shared/placementPacking.js';
import {publicationMutation} from '../base44/shared/publicationMutation.js';
import {encodeTargetBank,decodeTargetBank} from '../src/components/room/bass/targetBankStorage.js';
const bucket={seats:'Siège'.repeat(30000), evaluatedFinalists:[{p19:1.206,p20:5.017,phase:135}]};
const full={two_sub_result:bucket,four_sub_result:bucket,b_result:null,current_fingerprint:'c',raw_transfers_ref:{sha256:'x'}};
test('exact placement round trip and legacy read',async()=>{
 const packed=await packPlacement(full);
 assert.ok(JSON.stringify(packed).length<JSON.stringify(full).length/2);
 assert.deepEqual(await unpackPlacement(JSON.parse(JSON.stringify(packed))),full);
 assert.deepEqual(await unpackPlacement(full),full);
});
test('truncated and cross-quantity placement buckets fail closed',async()=>{
 const p=await packPlacement(full),v=p.two_sub_result;
 for(const bad of [p.four_sub_result,{...v,length:10},{...v,length:1e9},{...v,chunks:[]},{...v,chunks:['bad']}])
  await assert.rejects(unpackPlacement({...p,two_sub_result:bad}));
});
test('a large single seed restores exactly',async()=>{
 const b={baseDesignFingerprint:'fingerprint',metricSchemaVersion:1,targets:{m:{curve:'a'.repeat(1100000)}}};
 const p=await encodeTargetBank(b);assert.equal(p.count,1);assert.deepEqual(await decodeTargetBank(p),b);
});
test('retained publications are absent from the conditional patch',()=>{
 const old={'eng:v1:abc':bucket,'eng:v1:f00':{}};
 const patch={engineering_publications:{'eng:v1:abc':bucket,'eng:v1:d00':{n:2}},account_id:'a'};
 assert.deepEqual(publicationMutation(old,patch),{$set:{'engineering_publications.eng:v1:d00':{n:2},account_id:'a'},$unset:{'engineering_publications.eng:v1:f00':''}});
 assert.deepEqual(publicationMutation({'other.x':{}},patch),{$set:patch});
});
import {pruneHandoffCache,HANDOFF_STORAGE_PREFIX as prefix} from '../src/components/state/handoffRetention.js';
test('quota reserve protects active, recovery and unrelated entries',()=>{
 const items=new Map([[prefix+'a::1','a'.repeat(60)],[prefix+'a::2','b'.repeat(80)],[prefix+'a::3','c'.repeat(90)],['b44_roomdesigner_autosave_v3:1','pending'],['other','x']]);
 const storage={length:items.size,key:i=>[...items.keys()][i],getItem:k=>items.get(k)??null,removeItem:k=>items.delete(k)};
 assert.deepEqual(pruneHandoffCache(prefix+'a::3',{storage,incomingChars:150,budget:270}),[prefix+'a::2']);
 assert.equal(items.size,4);
});
test('repeated target spans are exact and bounded',async()=>{
 const curve=Array.from({length:9000},(_,i)=>[i,Math.sin(i)].join(' / ')).join(';');
 const bank={baseDesignFingerprint:'xx',metricSchemaVersion:3,targets:Object.fromEntries(Array.from({length:8},(_,i)=>[i,{data:[curve],label:'∆ [ ] '+i}]))};
 const packed=await encodeTargetBank(bank);
 assert.equal(packed.packing,'rp22-spans-gzip-v2');
 assert.deepEqual(await decodeTargetBank(packed),bank);
 assert.equal(await decodeTargetBank({...packed,originalLength:1}),null);
});
