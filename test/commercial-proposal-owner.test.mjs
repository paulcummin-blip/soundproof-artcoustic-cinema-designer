import test from 'node:test';
import assert from 'node:assert/strict';
import {proposalOwnerAccount as resolve} from '../src/components/proposal/proposalOwnerAccount.js';
const params = {user:{role:'admin'},master:true,active:'admin-ac',project:{id:'p',account_id:'owner'},projectId:'p',versionIds:['a','b'],versions:['a','b'].map(id=>({id,project_id:'p',account_id:'owner'}))};
test('master uses verified project and canonical version owner',()=>assert.equal(resolve(params),'owner'));
test('ordinary or unverified users keep their existing account scope',()=>{
 for(const patch of [{master:false},{user:{role:'user'}},{user:null}]) assert.equal(resolve({...params,...patch}),'admin-ac');
 assert.equal(resolve({...params,active:'owner'}),'owner');
});
test('cross-account selection fails closed for stale or mixed version identities',()=>{
 for(const patch of [{projectId:'other'},{versionIds:[]},{versions:[]},{project:null},{versions:[params.versions[0],{id:'b',project_id:'p',account_id:'other'}]},{versions:[params.versions[0],{id:'b',project_id:'other',account_id:'owner'}]}]) assert.throws(()=>resolve({...params,...patch}),/verified/);
});
