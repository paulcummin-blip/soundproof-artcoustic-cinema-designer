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
