import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialPoll} from '../src/lib/commercial/commercialPoll.js';
import {clientFailureSeverity} from '../base44/shared/systemHealth/operationMonitor.js';
import {assessOccurrence} from '../src/components/admin/system-health/guardianAssessment.js';
import {instrumentClientExperience,configureExperienceTransport,setExperienceContext} from '../src/components/systemHealth/clientExperienceMonitor.js';
const settle = () => new Promise(resolve => setImmediate(resolve));
test('hidden, offline, resume, in-flight, post-action, retry, recovery and cleanup', async () => {
 const win=new EventTarget(), doc=new EventTarget(), net={onLine:true};
 doc.visibilityState='hidden';
 let timer,delay,resolve,reject,shown;
 win.setTimeout=(fn,ms)=>{timer=fn;delay=ms;return 1;};
 win.clearTimeout=()=>{timer=null;};
 const calls=[];
 const poll=commercialPoll({win,doc,net,projects:true,valid:()=>true,loading:()=>{},apply:x=>shown=x,clear:()=>shown=null,
  read:(background,retry)=>{calls.push([background,retry]);return new Promise((a,b)=>{resolve=a;reject=b;});}});
 assert.equal(calls.length,0);
 const signal=()=>doc.dispatchEvent(new Event('visibilitychange'));
 doc.visibilityState='visible';signal();signal();
 assert.deepEqual(calls,[[false,false]]);
 resolve({data:3});await settle();assert.equal(delay,60000);
 net.onLine=false;win.dispatchEvent(new Event('offline'));assert.equal(timer,null);
 net.onLine=true;win.dispatchEvent(new Event('online'));signal();
 assert.equal(calls.length,2);assert.deepEqual(calls.at(-1),[true,false]);
 reject({quietPoll:true});await settle();assert.equal(shown,3);assert.equal(delay,15000);
 timer();assert.deepEqual(calls.at(-1),[false,true]);
 reject(new Error());await settle();assert.equal(shown,null);
 timer();resolve({data:4});await settle();assert.equal(shown,4);
 timer();poll.refresh();poll.refresh();const n=calls.length;
 resolve({data:5});await settle();assert.equal(calls.length,n+1);assert.equal(shown,4);
 assert.deepEqual(calls.at(-1),[false,false]);
 resolve({data:6});await settle();assert.equal(shown,6);
 poll.stop();assert.equal(timer,null);signal();assert.equal(calls.length,n+1);
});
test('only explicit background events are quiet',()=>{
 const route='/Projects', op='poll:getEffectivePromotion',code='DATA_REQUEST_FAILED';
 for(const extra of [{route:'/RoomDesigner'},{projectId:'p'},{versionId:'v'},{httpStatus:500},{testRunId:'t'},{userBlocked:true}])
  assert.equal(clientFailureSeverity(op,code,{route,...extra}),'high');
 for(const other of ['DESIGN_SAVE_FAILED','PROJECT_LOAD_FAILED','AUTHENTICATION_CONTEXT_FAILED','DOCUMENT_UPLOAD_FAILED'])
  assert.equal(clientFailureSeverity(op,other,{route}),'high');
 assert.equal(clientFailureSeverity('activity:recordAccountAccess',code,{route}),'low');
 assert.equal(clientFailureSeverity('recordAccountAccess',code,{route}),'high');
 const row={operation:op,page_path:route,error_code:code,severity:'low'};
 assert.equal(assessOccurrence(row).rule,'background_read');
 assert.equal(assessOccurrence({...row,user_blocked:true}).rule,'dealer_blocked');
});
test('real monitoring proxy tags first transport loss only and rejects writes',async()=>{
 const reports=[];
 configureExperienceTransport(async (_,payload)=>{reports.push(payload);return {recorded:true};});
 setExperienceContext({pagePath:'/Projects'});
 const client=instrumentClientExperience({entities:{},functions:{invoke:async()=>{throw new Error('Network Error');}}});
 await assert.rejects(client.functions.invokeDisplayPoll('saveDesignContext'),/Unsupported/);
 await assert.rejects(client.functions.invokeDisplayPoll('getEffectivePromotion'),{quietPoll:true});
 await settle();
 await assert.rejects(client.functions.invokeDisplayPoll('getEffectivePromotion',true),/Network Error/);
 await settle();
 assert.deepEqual(reports.map(x=>x.operation),['poll:getEffectivePromotion','function:getEffectivePromotion']);
});
test('legacy inferred activity flag is distinct from real account verification',()=>{
 const row={error_code:'AUTHENTICATION_CONTEXT_FAILED',operation:'recordAccountAccess',page_path:'/Projects',user_blocked:true,error_detail:'ERR_NETWORK'};
 assert.equal(assessOccurrence(row).rule,'activity_unverified');
 assert.equal(assessOccurrence({...row,operation:'getAccountAccessContext'}).rule,'dealer_blocked');
});
