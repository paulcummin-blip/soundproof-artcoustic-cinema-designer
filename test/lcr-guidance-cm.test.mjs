import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Renderer from 'react-test-renderer';
import Card from '@/components/room/LcrAcousticCentreGuidanceCard';
import {calculateLcrAcousticCentreBand as band,formatLcrCm,lcrRangeCm} from '@/components/utils/acoustics/acousticCentreBand';
const make=(ear,z)=>band({screenBottomHeightM:.453,viewableImageHeightM:1.8,seatedEarHeightM:ear,currentAcousticCentreM:z});
test('middle third and midpoint, whole cm card',()=>{
 const g=make(1.2,1.426);
 assert.equal(formatLcrCm(g.idealHeightM),'143 cm');
 assert.equal(lcrRangeCm(g.minHeightM,g.maxHeightM),'120–165 cm');
 const view=Renderer.create(React.createElement(Card,{guidance:g}));
 const str=JSON.stringify(view.toJSON());
 assert.match(str,/143 cm/);assert.match(str,/120–165 cm/);assert.doesNotMatch(str,/\d+\.\d+ cm/);view.unmount();
});
test('low screen, missing position, range bounds',()=>{
 const g=make(1.8,1.5);assert.equal(g.status,'review');assert.equal(g.idealHeightM,1.65);
 assert.equal(make(1.2,null).status,'unknown');assert.equal(make(1.2,1.1).status,'below');assert.equal(make(1.2,1.7).status,'above');
 assert.equal(lcrRangeCm(1.051,1.659),'106–165 cm');
 assert.equal(make(.9,1.2).minHeightM,make(.9,1.2).imageMiddleThirdBottomM);
});
