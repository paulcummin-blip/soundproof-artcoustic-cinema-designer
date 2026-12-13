import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { useScreenPlane } from '../src/components/room/rv/hooks/useScreenPlane.jsx';
import { computeMinimumScreenDepthM } from '../src/components/room/rv/utils/rvGeometry.jsx';

const speakers = [{role:'FC', model:'fixture'}];
const dims = () => ({widthM:0.2, depthM:0.082});
const actual = computeMinimumScreenDepthM({ frontObjects:speakers, getDims:dims });

function probe(overrides = {}) {
  const frames = [], published = [], screen = [];
  function Drawing() {
    const plane = useScreenPlane({
      placedSpeakers:speakers, frontSubs:[], getModelDimsM:dims,
      getCanonicalRole:role=>role, lcrAngleInfo:{L:0,R:0},
      screen:{floatDepthM:0.2}, onScreenPlaneYChange:v=>screen.push(v),
      appState:{screenFrontPlaneM:actual, setScreenFrontPlaneM:v=>published.push(v), ...overrides.app},
      readOnly:overrides.readOnly,
    });
    frames.push(plane.screenPlaneY);
    return null;
  }
  let drawing;
  act(()=>{ drawing=create(React.createElement(Drawing)); });
  act(()=>drawing.unmount());
  return {frames,published,screen};
}

test('Switching Plan / Split never publishes interim clearance to the automatic RSP',()=>{
  for (const view of ['Plan','Split']) {
    const {frames,published,screen}=probe();
    for (const values of [frames,published,screen]) {
      assert.deepEqual([...new Set(values.map(m=>Math.round(m*1000)))],[Math.round(actual*1000)],view);
    }
  }
});
test('Locked and read-only screen planes retain their authority',()=>{
  assert.deepEqual(probe({app:{screenPlaneLocked:true,lockedScreenFrontPlaneM:0.45}}).published,[0.45]);
  const report=probe({readOnly:true,app:{screenFrontPlaneM:0.42}});
  assert.deepEqual(report,{frames:[0.42],published:[],screen:[]});
});
