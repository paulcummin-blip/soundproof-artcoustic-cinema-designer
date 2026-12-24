// ADI-INT-01A.2 • The last length field can still have focus on the first Save click.
// Run with node --test --test-reporter=tap test/room-dimensions-first-save.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import Renderer, { act } from 'react-test-renderer';

const { outputFiles } = await build({
  stdin: { resolveDir: process.cwd(), contents:
    'export {default as Gate} from "@/components/state/RoomDimensionsRequired";' },
  alias: { '@': process.cwd() + '/src' }, platform: 'node', format: 'cjs',
  external: ['react'], bundle: true, write: false, logLevel: 'silent',
  plugins: [{ name: 'disposable', setup(b) {
    b.onResolve({filter: /^(react-router-dom|@\/api\/base44Client|@\/components\/state\/(projectHydrationStore|projectReadCache))$/},
      () => ({path:'disposable',namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'}, () => ({contents:
      'export const Link=() => null, base44=fixture, invalidateProjectRead=()=>{}, setProjectIdentity=()=>{};'}));
  }}]
});

async function room() {
  const writes = [];
  const fixture = { entities:{Project:{get: async()=>({}), update:async(id,data)=>writes.push(data)}} };
  const module = { exports:{} };
  new Function('require','module','exports','fixture','window',outputFiles[0].text)(createRequire(import.meta.url),module,module.exports,fixture,{localStorage:{getItem:()=>null},addEventListener(){}});
  let tree;
  await act(async()=>{tree=Renderer.create(React.createElement(module.exports.Gate,{projectId:'disposable'}));});
  const input = i=> tree.root.findAllByType('input')[i].props;
  const save = ()=>tree.root.findAllByType('button').at(-1).props;
  function type(i,value) {
    act(()=>input(i).onFocus());
    act(()=>input(i).onChange({target:{value}}));
  }
  const blur = i=>act(()=>input(i).onBlur());
  type(0,'6'); blur(0); type(1,'4'); blur(1);
  return {type,blur,save,writes,close:()=>act(()=>tree.unmount())};
}

for(const blurFirst of [true,false]) test('last valid draft enables first Save • blur before click '+blurFirst,async()=>{
  const r=await room();
  try {
    assert.equal(r.save().disabled,true);
    r.type(2,'2.755');
    assert.deepEqual(r.writes,[]);
    assert.equal(r.save().disabled,false);
    if(blurFirst) r.blur(2);
    await act(async()=>{await r.save().onClick();});
    assert.deepEqual(r.writes,[{room_length:6,room_width:4,room_height:2.755,room_dimensions_pending:false,room_dimensions_edited:true}]);
    assert.equal(r.save().disabled,true);
  } finally {r.close();}
});

test('empty or invalid final field never enables saving',async()=>{
  const r=await room();
  try {
    for(const value of ['.', '0','']) {
      r.type(2,value);
      assert.equal(r.save().disabled,true);
      r.blur(2);
      assert.equal(r.save().disabled,true);
    }
    assert.deepEqual(r.writes,[]);
  } finally {r.close();}
});
