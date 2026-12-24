import {test} from 'node:test';
import assert from 'node:assert/strict';
import { libraryEntry } from '../src/components/library/libraryNavigation.js';
import { beginProjectHydration, markIdentityMissing, getProjectHydration, setProjectIdentity,
  failProjectHydration, resetProjectHydration } from '../src/components/state/projectHydrationStore.js';
const entry = (search='', path='/ProjectProposalAssets') => libraryEntry(path, search, getProjectHydration());

test('Library offers a project choice on empty or missing implicit selection only',()=>{
  resetProjectHydration();
  assert.equal(entry(),'choose');
  beginProjectHydration('previous');
  assert.equal(entry(),'normal');
  markIdentityMissing('previous');
  assert.equal(entry('?tab=reports'),'choose');
  assert.equal(entry('', '/RoomDesigner'),'normal');
  for (const name of ['projectId','id','project']) {
    assert.equal(entry('?'+name+'=previous'),'normal');
    assert.equal(entry('?'+name+'=mine'),'switching');
  }
  failProjectHydration('previous','Project not found',{httpStatus:503});
  assert.equal(entry(),'normal');
  resetProjectHydration();
});

test('Explicit link waits for the requested project and retains the standard checks',()=>{
  beginProjectHydration('mine');
  setProjectIdentity('mine',{name:'My room'});
  assert.equal(entry(),'normal');
  assert.equal(entry('?projectId=other'),'switching');
  beginProjectHydration('other');
  markIdentityMissing('other');
  assert.equal(entry('?projectId=other'),'normal');
  assert.equal(getProjectHydration().status,'failed');
  beginProjectHydration('mine');
  setProjectIdentity('mine',{name:'My room'});
  markIdentityMissing('other');
  assert.equal(entry('?tab=proposals'),'normal');
  assert.equal(getProjectHydration().identity.name,'My room');
  resetProjectHydration();
});

test('A null project read from Designer stays blocked on direct links, not on implicit Library entry',()=>{
  beginProjectHydration('old');
  failProjectHydration('old','Project not found',{failureType:'not_found',operation:'readProjectRecord'});
  assert.equal(entry(),'choose');
  assert.equal(entry('?projectId=old'),'normal');
  failProjectHydration('old','Missing version',{failureType:'not_found',operation:'readProjectVersionRecord'});
  assert.equal(entry(),'normal');
  resetProjectHydration();
});
