import {beginForegroundSearch} from '../src/components/room/bass/foregroundSearchPriority.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrimaryLedWorkerPool} from '../src/components/room/bass/primaryLed/primaryLedWorkerPool.js';

test('foreground searches retain completed work and resume remaining layouts in order',async()=>{
  const jobs=[];
  const pool=createPrimaryLedWorkerPool({size:2,createWorker:()=>({
    postMessage({jobId,layout}){jobs.push([layout,()=>this.onmessage({data:{jobId,type:'complete',result:layout}})])},
    terminate(){}
  })});
  const results=[1,2,3,4].map(layout=>pool.evaluateLayout({layout}));
  const release=beginForegroundSearch(), finish=beginForegroundSearch();
  try {
    jobs[1][1](); jobs[0][1]();
    release(); release();
    assert.deepEqual(jobs.map(j=>j[0]),[1,2]);
    finish();
    assert.deepEqual(jobs.map(j=>j[0]),[1,2,3,4]);
    jobs[3][1](); jobs[2][1]();
    assert.deepEqual(await Promise.all(results),[1,2,3,4]);
  } finally {pool.terminate();release();finish()}
});
test('obsolete queued layouts are cancelled without starting a worker',async()=>{
  let spawned=0;
  const release=beginForegroundSearch();
  const pool=createPrimaryLedWorkerPool({createWorker:()=>{spawned++;throw Error()}});
  const job=pool.evaluateLayout({layout:1});
  pool.terminate();release();
  assert.equal((await job).reason,'cancelled');
  assert.equal(spawned,0);
});
test('failed worker creation during resume cannot interrupt foreground cleanup',async()=>{
  const release=beginForegroundSearch();
  const pool=createPrimaryLedWorkerPool({size:1,createWorker:()=>{throw Error()}});
  const job=pool.evaluateLayout({layout:1});
  release();
  assert.equal((await job).reason,'worker-error');
  pool.terminate();
});
