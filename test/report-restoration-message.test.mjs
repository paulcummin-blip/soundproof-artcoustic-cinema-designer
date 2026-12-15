import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reportIntegrityMessage,validateReportExportIntegrity} from '../src/components/report/reportExportIntegrity.js';
test('a pending frozen read blocks issue without warning that evidence is missing',()=>{
 const bass={hydrationSettled:false,authoritative:false};
 const result=validateReportExportIntegrity({publication:{provenance:{bass_fingerprint:'selected'}},completedBassAuthority:bass});
 assert.equal(result.ready,false);
 assert.equal(reportIntegrityMessage(result,bass,true),'Checking saved engineering…');
 assert.equal(result.ready,false);
 assert.match(reportIntegrityMessage(result,{...bass,hydrationSettled:true},true),/PDF not ready: No restored/);
 assert.match(reportIntegrityMessage(result,{...bass,error:'offline'},true),/PDF not ready/);
 assert.equal(reportIntegrityMessage({ready:false,issues:['Geometry mismatch']},bass,false),'PDF not ready: Geometry mismatch');
 assert.equal(reportIntegrityMessage({ready:true},bass,true),null);
});
