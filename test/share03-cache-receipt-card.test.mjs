import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Exercise the real Projects status store with only its network/UI dependencies substituted.
async function loadStore(responses) {
  const calls = [];
  let source = await readFile(new URL('../src/components/state/projectEditingStatusStore.js', import.meta.url), 'utf8');
  source = source.replace(/^import .*;$/gm, '');
  const transport = `
    const base44 = {}, newCorrelationId = () => "test";
    let queue, calls;
    export function inject(q,c) { queue=q; calls=c; }
    async function invokePilotRequest(client,payload) {
      calls.push(payload);
      const next=queue.shift();
      if(next instanceof Error) throw next;
      return {data:next};
    }
  `;
  const store = await import('data:text/javascript,' + encodeURIComponent(transport + source) + '#' + Math.random());
  store.inject(responses,calls);
  return {store,calls};
}
const receipt = { editing_enabled:true, unresolved_save:true, verify_cache_operation:'op-7' };

test('the card verifies the exact advertised operation and reads a new holder before showing availability', async () => {
  const {store,calls}=await loadStore([receipt,{recovered:true},{editing_enabled:true,holder_role:'owner'}]);
  assert.equal(await store.refreshEditingStatus(['p']),true);
  assert.deepEqual(calls.map(x=>x.action),['holder','recover','holder']);
  assert.equal(calls[1].save_id,'op-7');
  assert.equal(store.getProjectEditingHolder('p'),'owner');
});
test('an ambiguous response stays blocked and defers to the next status poll', async () => {
  const {store,calls}=await loadStore([receipt,new Error('409')]);
  assert.equal(await store.refreshEditingStatus(['p']),false);
  assert.equal(store.getProjectEditingHolder('p'),'reconciling');
  assert.deepEqual(calls.map(x=>x.action),['holder','recover']);
});
test('a different participant cannot initiate receipt verification from the card', async () => {
  const {store,calls}=await loadStore([{editing_enabled:true,unresolved_save:true}]);
  assert.equal(await store.refreshEditingStatus(['p']),true);
  assert.equal(store.getProjectEditingHolder('p'),'reconciling');
  assert.deepEqual(calls.map(x=>x.action),['holder']);
});
test('a closed browser needs no active UI for the scheduled worker; only an authenticated admin may enter it', async () => {
  let source = await readFile(new URL('../base44/functions/reconcileExpiredCacheReceipts/entry.ts',import.meta.url),'utf8');
  source=source.replace(/^import .*;$/gm,'');
  const deps=`let user=null; let checks=0; export function login(u) { user=u; }
    export function count() {return checks;}
    const createClientFromRequest=()=>({auth:{me:async()=>user},asServiceRole:{entities:{}}});
    const reconcileExpiredCacheReceipts=async()=>{checks++;return {settled:0,failed:0};};`;
  const entry=await import('data:text/javascript,'+encodeURIComponent(deps+source));
  for (const [u,status] of [[null,401],[{role:'user'},403],[{role:'admin'},200]]) {
    entry.login(u);
    assert.equal((await entry.default(new Request('https://test.invalid'))).status,status);
  }
  assert.equal(entry.count(),1);
});

test('fresh available card makes no duplicate read, pending card verifies, later poll sees a new holder', async () => {
  const {store,calls}=await loadStore([
    {editing_enabled:true,unresolved_save:true,verify_publication_operation:'publication'},
    {recovered:true},{editing_enabled:true},{editing_enabled:true,holder_role:'owner'}]);
  const ids=store.initialCardReads(['available','pending'],{availableCards:['available']});
  assert.deepEqual(ids,['pending']);
  assert.equal(store.getProjectEditingAvailable('available'),true);
  await store.refreshEditingStatus(ids);
  assert.equal(calls[1].save_id,'publication');
  assert.ok(calls.every(c=>c.project_id==='pending'));
  await store.refreshEditingStatus(['available']);
  assert.equal(store.getProjectEditingHolder('available'),'owner');
});
