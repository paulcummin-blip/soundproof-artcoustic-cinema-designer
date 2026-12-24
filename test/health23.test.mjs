import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cacheMatchesSharedIdentity} from '../base44/shared/sharedEngineeringEvidence.js';
import {recoveryMessage} from '../src/components/documentWorkflow/resultsNotice.js';
import {detectConflictingBassRecords} from '../src/components/report/conflictingBassRecordCheck.js';
const p={id:'P',account_id:'A'},v={id:'V'},row={project_id:'P',version_id:'V',account_id:'A'};
test('HEALTH-23 exact owner and legacy absence remain distinct from conflicts',()=>{
 assert.equal(cacheMatchesSharedIdentity(row,p,v),true);
 assert.equal(cacheMatchesSharedIdentity({...row,account_id:null},p,v),true);
 for(const key of Object.keys(row))assert.equal(cacheMatchesSharedIdentity({...row,[key]:'wrong'},p,v),false);
});
test('HEALTH-23 ownership conflicts direct the dealer to support without a reopen loop',()=>{
 const copy=recoveryMessage('ownership_conflict');
 assert.match(copy,/administrator/);assert.doesNotMatch(copy,/reopen/i);
});
test('HEALTH-23 original matching fingerprint alone cannot promote an uncalculated record',()=>{
 const cache={current_fingerprint:'F',status:'uncalculated'};
 assert.equal(detectConflictingBassRecords([cache],'F').noCurrent,true);
 assert.equal(detectConflictingBassRecords([{...cache,status:'complete'}],'F').noCurrent,false);
});
test('HEALTH-23 explicit refresh checks stored stale status before writing or exporting',()=>{
 const page=readFileSync(new URL('../src/pages/RP22ClientReport.jsx',import.meta.url),'utf8');
 assert.match(page,/const refreshingEvidence = updateRequested && \(savedReport.saved\?\.status === REPORT_SNAPSHOT_STATUS.STALE/);
 assert.match(page,/autoIntentEnabled = !translating && !refreshingEvidence/);
 assert.match(page,/reportSnapshot.saved\?\.status === REPORT_SNAPSHOT_STATUS.STALE\)[\s\S]{0,80}onRun: reportSnapshot.regenerate/);
 assert.match(page,/!refreshingEvidence,\s*onRun: handleStoreOnly/);
});
