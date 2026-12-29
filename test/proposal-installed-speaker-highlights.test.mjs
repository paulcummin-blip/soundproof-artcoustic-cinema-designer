import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectProposalSuccesses as select, spatialGainSentence } from '../src/components/proposal/keyPerformanceHighlightsAuthority.js';
import { METHOD_PAGE } from '../src/components/proposal/print/proposalPackAuthority.js';

function design(format, ids, layout = {}) {
  return {
    system: { configuration: { dolby_config: format }, channel_layout: layout },
    rp22: { target_level:'L2', parameter_headlines:ids.map(parameter_id => ({
      parameter_id, formatted_value: parameter_id === 11 ? '0' : '2 dB', level:'L4'
    })) }
  };
}
test('Cinema B uses the two surrounds without treating four subs as heights',()=>{
  const snapshot = design('5.1',[6,7,9,10,11,13,17],{bed_channels:5,subwoofer_count:4,overhead_channels:0});
  const before = structuredClone(snapshot);
  const rows = select(snapshot);
  assert.deepEqual(rows.map(row=>row.id),[6,11,13,17]);
  assert.doesNotMatch(JSON.stringify(rows)+spatialGainSentence(snapshot),/overhead|above|behind you|wide/i);
  assert.equal(rows.find(row=>row.id===11).result,'0');
  assert.match(rows.find(row=>row.id===11).gain,/recommended zone/);
  assert.deepEqual(snapshot,before);
});
test('Only relevant groups and eligible measurements appear for a height system',()=>{
  const snapshot = design('7.1.4',[9,10,11,13,17]);
  const rows = select(snapshot);
  assert.deepEqual(rows.map(r=>r.id),[9,10,11,13,17]);
  assert.match(rows[2].area,/Surround and overhead/);
  assert.doesNotMatch(rows[2].gain,/distinct|ear level/i);
  assert.match(rows.at(-1).area,/overhead/);
  assert.match(spatialGainSentence(snapshot),/above/);
  snapshot.rp22.parameter_headlines[0].applicable=false;
  snapshot.rp22.parameter_headlines[1].meets_target=false;
  snapshot.rp22.parameter_headlines[2].formatted_value='1';
  snapshot.rp22.parameter_headlines[3].assumed=true;
  snapshot.rp22.parameter_headlines[4].level='L1';
  assert.deepEqual(select(snapshot).map(r=>r.id),[11]);
  assert.doesNotMatch(select(snapshot)[0].gain,/each speaker/i);
});
test('A subwoofer count, missing layout or screen-only system cannot create heights',()=>{
  for(const format of ['5.4','3.1',null]) {
    const snapshot=design(format,[9,10,11,13,17]);
    assert.doesNotMatch(JSON.stringify(select(snapshot)),/overhead/i);
    if(format!=='5.4') assert.equal(select(snapshot).length,0);
  }
});
test('The recorded channel count takes priority over layout shorthand',()=>{
  const snapshot=design('7.1.4',[9,10,11,17],{overhead_channels:0});
  assert.deepEqual(select(snapshot).map(r=>r.id),[11,17]);
  assert.doesNotMatch(JSON.stringify(select(snapshot)),/overhead/i);
});
test('The method page closes on the design balance',()=>{
  assert.equal(METHOD_PAGE.closing.body.length,1);
  assert.match(METHOD_PAGE.closing.body[0],/Spatial Resolution, Dynamic Range and Timbre Matching/);
  assert.doesNotMatch(JSON.stringify(METHOD_PAGE),/highest possible score/i);
});