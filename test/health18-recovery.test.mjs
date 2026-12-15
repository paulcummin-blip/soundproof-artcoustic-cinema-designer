import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saveAndVerifyDesignContext} from '../src/components/adi/designContext/saveAndVerifyDesignContext.js';
import {contextRevision} from '../src/components/adi/designContext/designContextPersistence.js';
import {readWithRecovery} from '../src/components/adi/designContext/contextReadRecovery.js';
import {createRequestCoordinator} from '../src/lib/rateLimitCoordination.js';
const failure = (status, data={}) => Object.assign(new Error('unavailable'),{response:{status,data}});
const items = [{question_id:'seat',status:'answered',answer:'Keep the aisle clear.'}];
const record = {id:'r', project_id:'p', version_id:'v',context_items:items,updated_at:'t1'};
function fixture(invoke, control={}) {
  return {base44:{functions:{invoke}},projectId:'p',versionId:'v',items,shared:true,
    editingControl:{projectId:'p',status:'editing',session:'s',fence:3,expiresAt:Date.now()+30000,...control},
    expectedRevision:'dc2:none',designRevision:'v1'};
}
test('HEALTH-18 waits out a 22 second hint within the existing lease and never extends an expired lease', async()=>{
  let at=0, timer, calls=0;
  const q=createRequestCoordinator({now:()=>at,schedule:(fn,ms)=>{timer={fn,ms};return timer},cancel:()=>{}});
  await assert.rejects(q.run('renew',async()=>{throw failure(503,{rate_limited:true,retry_after:'22'})}));
  await assert.rejects(q.run('renew',async()=>++calls,{deadline:18000}));
  const allowed=q.run('renew',async()=>++calls,{deadline:23900});
  assert.equal(calls,0);assert.equal(timer.ms,22000);
  at=22000;timer.fn();assert.equal(await allowed,1);
  at=24000;await assert.rejects(q.run('renew',async()=>++calls,{deadline:23900}));
  assert.equal(calls,1);
});
test('HEALTH-18 retries only an eligible current read once, observing both 429 and 503', async()=>{
  for (const status of [429,503,500]) {
    let calls=0,delay;
    const result=await readWithRecovery(async()=>{if(++calls===1) throw failure(status,{retry_after:'4'});return 5},()=>true,ms=>{delay=ms});
    assert.deepEqual([result,calls,delay],[5,2,4000]);
  }
  for(const status of [403,409,429]){
    let calls=0;
    await assert.rejects(readWithRecovery(async()=>{calls++;throw failure(status)},()=>true,()=>{}));
    assert.equal(calls,1);
  }
  let active=true,calls=0;
  await assert.rejects(readWithRecovery(async()=>{calls++;throw failure(503)},()=>active,()=>{active=false}));
  assert.equal(calls,1);
});
test('HEALTH-18 interrupted shared answer save is reconciled by read, never blindly replayed', async()=>{
  for(const stored of [record,null,{...record,context_items:[]}]){
    let writes=0,reads=0;
    const opts=fixture(async(fn,body)=>{
      if(fn==='saveDesignContext'){writes++;throw failure(500)}
      assert.equal(body.read_only,true);reads++;
      return {data:{ok:true,design_revision:'v1',record:stored}};
    });
    if (stored===record) assert.equal(await saveAndVerifyDesignContext(opts),contextRevision(record));
    else await assert.rejects(saveAndVerifyDesignContext(opts));
    assert.deepEqual([writes,reads],[1,1]);
    assert.equal(opts.items[0].answer,'Keep the aisle clear.');
  }
});
test('HEALTH-18 no answer mutations under uncertain, stale or expired editing authority', async()=>{
  for(const patch of [{status:'verifying'},{projectId:'another'},{expiresAt:0},{session:null},{fence:null}]){
    let calls=0;
    await assert.rejects(saveAndVerifyDesignContext(fixture(async()=>{calls++},patch)));
    assert.equal(calls,0);
  }
});
test('HEALTH-18 an answer conflict cannot become a success through retry', async()=>{
  let calls=0;
  await assert.rejects(saveAndVerifyDesignContext(fixture(async()=>{calls++;throw failure(409)})),e=>e.response.status===409);
  assert.equal(calls,1);
});
test('HEALTH-18 a changed design cannot be confirmed by old answers', async()=>{
  const opts=fixture(async fn=>fn==='saveDesignContext'
    ? {data:{ok:true,saved:true,verified:true,context_revision:contextRevision(record)}}
    : {data:{ok:true,record,design_revision:'another'}});
  await assert.rejects(saveAndVerifyDesignContext(opts),e=>e.status===409);
});
