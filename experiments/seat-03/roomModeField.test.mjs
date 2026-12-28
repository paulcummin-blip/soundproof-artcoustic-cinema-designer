// SEAT-08B: replaces the retired theoretical node proximity tests.
// node --import ./test/_alias-register.mjs experiments/seat-03/roomModeField.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { guideDepth, guideInk, assessCurve, driveReference } from '@/components/room/bass/seatingGuide/guideAssessment';
import { guideInputs, listenerPosition } from '@/components/room/bass/seatingGuide/guideInputs';
import { guideGrid } from '@/components/room/bass/seatingGuide/guideField';
import { paintGuide } from '@/components/room/bass/seatingGuide/guidePaint';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physics } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import { buildFrequencyAxis } from '@/bass/core/rewCorePrimitives';
import { fixture } from './compare.mjs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import RvSeatLayer from '@/components/room/rv/render/RvSeatLayer';

test('whole dB, fixed continuous ink scale, no percentile redistribution', () => {
  assert.deepEqual([-9,0,3.9,4,5.9,6,6.9,10.9].map(guideDepth),[0,0,3,4,5,6,6,10]);
  for(const db of [0,1,2,3,3.9]){const [r,g,b]=guideInk(db);assert.ok(r===g&&g===b||guideInk(db)[3]===0);}
  for(let db=4; db<=30; db++) assert.ok(guideInk(db)[3]>=guideInk(db-1)[3]);
  const sources=[{tuning:{gainDb:0}}];
  assert.equal(driveReference(sources,94),94);
  assert.equal(driveReference([{tuning:{gainDb:-6}}],94),88);
});

test('SEAT-16G: sustained troughs survive, narrow nulls and uniform level do not, bands stay separate',()=>{
  const curve = fn => assessCurve(buildFrequencyAxis(15,200,96).map((frequency,i)=>({frequency,spl:fn(i)})),0);
  assert.deepEqual(curve(()=>-8.5),{standard:0,focus:0});
  // Two-sample null near 40 Hz: no longer counts.
  assert.deepEqual(curve(i=>i===136||i===137?-30:0),{standard:0,focus:0});
  // Half-octave loss centred near 42 Hz counts in both bands.
  const broad=curve(i=>i>=119&&i<=167?-10.5:0);assert.ok(broad.standard>=9&&broad.focus>=9);
  // Half-octave loss near 100 Hz counts in the wide band only.
  const upper=curve(i=>i>=239&&i<=287?-7.5:0);assert.ok(upper.standard>=4&&upper.standard<9&&upper.focus===0);
});

test('no map invalidation for XY/priority/display; canonical electronics, geometry, boundary and height drive the map',()=>{
  const {room,seats}=fixture(5,'eight');
  const active={id:'s',legacyGroup:'rear',model:'SUB2-12',position:{x:2,y:5},bottomHeightM:0.3,delayMs:2,gainDb:-3,polarity:-1,tuningSource:'v2-optimised'};
  const state={subwooferInstancesStatus:'valid',subwooferInstances:[active,{...active,id:'off',enabled:false}]};
  const authority={normalizedPhysicsOptions:physics,autoAlignDelays:{s:8}};
  const inputs=()=>guideInputs(state,authority,room,seats.slice(1));
  const start=inputs(); assert.equal(start.subsForSimulation.length,1);
  assert.equal(start.subsForSimulation[0].tuning.delayMs,2);
  assert.equal(start.z,1.2);assert.equal(listenerPosition(seats[5]).z,1.35);
  seats[1].x+=0.5;seats[1].priority='secondary';state.zoom=3;state.splConfig={power:1};
  assert.deepEqual(inputs(),start);
  for(const [key,value] of Object.entries({delayMs:4,gainDb:1,polarity:1,bottomHeightM:1,phaseControlDeg:42,position:{x:2.5,y:5}})){
    const previous=active[key];active[key]=value;assert.notDeepEqual(inputs(),start);active[key]=previous;
  }
  seats[1].z=1.4; assert.equal(inputs().z,1.4);seats[1].z=1.2;
  state.subwooferInstances.push({...active,id:'other',legacyGroup:null});assert.equal(inputs().subsForSimulation.length,2);
  state.subwooferInstances.pop();authority.normalizedPhysicsOptions={...physics,roomDamping:7};assert.notDeepEqual(inputs(),start);
  authority.normalizedPhysicsOptions=physics;active.tuningSource='manual';assert.equal(inputs().subsForSimulation[0].tuning.delayMs,10);
  active.enabled=false;assert.equal(inputs(),null);
});

test('grid evaluates every point once, the raster preserves even a lone severe node',()=>{
  const keys=new Set();let field;
  const run=guideGrid({roomDims:{widthM:4,lengthM:4},z:1.2},points=>points.map(p=>{
    const id=`${p.x}/${p.y}`;assert.ok(!keys.has(id));keys.add(id);
    return {standard:p.x===2&&p.y===2?17:0,focus:0};
  }));
  for(const part of run) if(part) field=part;
  assert.equal(keys.size,441);assert.ok(field.complete);
  let pixels;
  paintGuide(field.standard,{createImageData:()=>({data:new Uint8ClampedArray(201*201*4)}),putImageData:image=>pixels=image.data},201,201);
  const alpha=x=>pixels[(100*201+x)*4+3];
  assert.equal(alpha(100),guideInk(17)[3]);
  assert.ok(alpha(95)>0 && alpha(95)<alpha(100));assert.equal(alpha(90),0);
});

test('actual plan seat markup: red only at significant cancellation, priority outlines stable at 60%, 100%, 200%, 400%',()=>{
  const seats=fixture(1,'eight').seats;
  for(const zoom of [0.6,1,2,4]) for(const modeField of [null,[8,9],[9,8],null]){
    const output=renderToStaticMarkup(React.createElement('svg',null,React.createElement('g',{transform:`scale(${zoom})`},React.createElement(RvSeatLayer,{
      seatingPositions:[seats[1],seats[5]],modeField,toPx:(x,y)=>[100*x,100*y],scale:100,exportMode:'default',rowDistanceLabelSeatIds:new Set(),rowFrontWallLabelSeatIds:new Set(),
    }))));
    const ovals=output.match(/<ellipse[^>]+stroke-width="[12]"[^>]*>/g);
    assert.equal(ovals.length,2);assert.match(ovals[0],/stroke="#1B1A1A" stroke-width="2"/);assert.match(ovals[1],/stroke="#8A8A87" stroke-width="1"/);
    ovals.forEach((o,i)=>assert.equal(o.includes('#92132C'),modeField?.[i]>=9));
  }
});