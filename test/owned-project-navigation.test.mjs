import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

test('explicit owned opens discard stale project and version reads and retain single flight', async () => {
  const result = await build({
    entryPoints:['src/components/state/projectReadCache.js'], bundle:true, write:false, format:'esm',
    plugins:[{name:'fixture',setup(b) {
      b.onResolve({filter:/^@\//}, a=>({namespace:'fixture',path:a.path}));
      b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
        export const base44=globalThis.ownedReadFixture;
        export const isSharedProject=()=>false,isSharedVersion=()=>false;
        export const getSharedVersionRecord=null,getSharedProjectIdByVersion=null,getSharedReadContext=null,
          fetchSharedRecord=null,invalidateSharedRecord=null,engineeringEntity=null;
      `}));
    }}]
  });
  let version='v1',seats=3,calls=0;
  globalThis.ownedReadFixture={entities:{
    Project:{filter:async()=>{calls++;return [{active_version_id:version}]}},
    ProjectVersion:{filter:async({id})=>{calls++;return [{id,seats}]}}
  }};
  try {
    const m=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
    for (const [index,[v,n]] of [['v1',3],['v1',6],['v2',4],['v1',7]].entries()) {
      version=v;seats=n;
      m.beginOwnedOpen();
      assert.equal(m.getOwnedOpenSequence(),index+1);
      const [a,b]=await Promise.all([m.readProjectRecord('p'),m.readProjectRecord('p')]);
      assert.equal(a,b);assert.equal(a.active_version_id,v);
      assert.deepEqual(await m.readProjectVersionRecord(v),{id:v,seats:n});
      assert.equal(calls,2*(index+1));
    }
  } finally {delete globalThis.ownedReadFixture}
});
