import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyTechnicalAppendix} from '../src/components/report/client/verifyTechnicalAppendix.js';

const issue={projectId:'P',versionId:'V',issueFingerprint:'E',activeCabinets:4,requireDesignRating:true};
function mounted({summary='Summary',project='P',version='V',fingerprint='E',rating=true,rows=4}={}) {
 const blocks={
   'performance-summary':{textContent:summary,dataset:{reportProject:project, reportVersion:version,reportEngineering:fingerprint}},
   'asdr-scorecard':rating?{textContent:'Rating'}:null,
   'saved-dsp':rows?{querySelectorAll:sel=>sel==='tbody tr'?{length:rows}:[]}:null
 };
 const appendix={querySelector:sel=>blocks[sel.match(/"([^"]+)"/)?.[1]]};
 return {querySelector:sel=>sel==='.project-report-technical-document'?appendix:null};
}
test('Drawings alone cannot admit a delayed technical appendix',()=>{
 for (const data of [{summary:' '},{version:'old'},{project:'old'},{fingerprint:''},{fingerprint:'old'},{rating:false},{rows:0},{rows:3},{rows:5}]) {
   assert.throws(()=>verifyTechnicalAppendix(mounted(data),issue),/technical pages/);
 }
 assert.throws(()=>verifyTechnicalAppendix(null, issue));
 assert.doesNotThrow(()=>verifyTechnicalAppendix(mounted(),issue));
});
test('Hidden design rating and no active subs require no invented pages',()=>{
 assert.doesNotThrow(()=>verifyTechnicalAppendix(mounted({rows:0,rating:false}),{...issue,activeCabinets:0,requireDesignRating:false}));
});
test('Both sections use the same verified authority and export checks it before freezing pages',()=>{
 const source=file=>readFileSync(file,'utf8');
 const tech=source('src/pages/RP22Report.jsx');
 assert.match(tech,/parent\?\.engineering \?\? independentAuthority/);
 assert.match(tech,/useVersionedEngineeringAuthority\(parent \? null : explicitProjectId/);
 assert.match(source('src/pages/RP22ClientReport.jsx'),/engineering: authority.engineeringAuthority/);
 const capture=source('src/components/report/client/useClientReportPdfExport.js');
 assert.ok(capture.indexOf('verifyTechnicalAppendix(findReportPrintNode')>0);
 assert.ok(capture.indexOf('verifyTechnicalAppendix(findReportPrintNode')<capture.indexOf('snapshotIssuedComposition(issuedDocument.documentType)'));
});

