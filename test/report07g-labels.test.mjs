import {test} from 'vitest';
import assert from 'node:assert/strict';
import {shortDocumentTitle} from '../src/components/library/libraryDocumentTitle.js';
import {getProposalTypeLabel} from '../src/components/proposal/proposalTypes.js';
import {issuedDocumentLabel,documentTypeForProposalType} from '../src/components/library/issuedDocument/issuedDocumentTypes.js';
import {buildProposalReportTitle} from '../src/components/report/reportPdfTitle.js';
test('Single-design proposals have one visible name and the original stored identity',()=>{
 const type=documentTypeForProposalType('system_summary');
 assert.equal(type,'system_design_summary');
 const row=Object.freeze({document_type:type,title:'System Design Summary',filename:'Sound Proof System Design Summary - Cinema C.pdf'});
 for(const label of [shortDocumentTitle(row),issuedDocumentLabel(type),getProposalTypeLabel('system_summary')])assert.equal(label,'Client Proposal');
 assert.equal(buildProposalReportTitle('Cinema C','system_summary',{versionNames:['HEALTH-25 C']}),'Sound Proof Client Proposal - Cinema C - HEALTH-25 C');
 assert.equal(row.filename,'Sound Proof System Design Summary - Cinema C.pdf');
 assert.equal(shortDocumentTitle({...row,translation:true,title:'Kundeoplæg'}),'Kundeoplæg');
 assert.equal(shortDocumentTitle({document_type:'proposal',title:'Private Cinema'}),'Private Cinema');
 assert.equal(shortDocumentTitle({document_type:'project'}),'Technical Report');
 assert.equal(getProposalTypeLabel('comparison'),'System Design Comparison');
});
