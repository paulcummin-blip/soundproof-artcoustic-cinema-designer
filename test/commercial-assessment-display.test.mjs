import test from 'node:test';
import assert from 'node:assert/strict';
import { assessmentDisplayState, resolveBassLifecycleState } from '../src/components/room/bass/bassCalculationLifecycle.js';
const current = Object.freeze({code:'current', label:'Performance Current', message:'Calculated and saved.'});
test('A verified intermediate publication cannot show completion during active ADI phases',()=>{
 for(const workflowStatus of ['calculating','optimising','applying','recalculating','publishing']){
  const lifecycle=resolveBassLifecycleState({workflowStatus,calculationInProgress:false,authorityStatus:'AUTHORITATIVE'});
  const view=assessmentDisplayState(current,lifecycle);
  assert.equal(view.code,'calculating');
  assert.equal(view.label,'Assessment running');
  assert.match(view.message,/saved/);
  assert.equal(current.code,'current');
 }
 assert.equal(assessmentDisplayState(current,'complete'),current);
});
test('Active assessment preserves publication, save, retry and stale states',()=>{
 for(const code of ['saving','publishing','save_failed','preview_only','update_required','calculating','calculated_not_published']){
  const state={code,attention:true,actionLabel:'Retry'};
  assert.equal(assessmentDisplayState(state,'searching'),state);
 }
});
