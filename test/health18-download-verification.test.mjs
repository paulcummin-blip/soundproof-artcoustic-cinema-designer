import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyIssuedPdf} from '../src/components/library/issuedDocument/verifyIssuedPdf.js';
import {signIssuedDocumentRecord} from '../base44/shared/issuedDocumentRead.js';
const pdf=new Blob(['%PDF-1.7 fixture']);
const sha256=createHash('sha256').update('%PDF-1.7 fixture').digest('hex');
const receipt={sha256,size:pdf.size};
test('download verifies actual bytes and rejects different content, invalid header or wrong length',async()=>{
 assert.deepEqual(await verifyIssuedPdf(pdf,receipt),receipt);
 await assert.rejects(verifyIssuedPdf(new Blob(['%PDF-1.6 fixture']),receipt));
 await assert.rejects(verifyIssuedPdf(new Blob(['xxxxx1.7 fixture']),receipt));
 await assert.rejects(verifyIssuedPdf(pdf,{sha256,size:33}));
 assert.equal(await verifyIssuedPdf(pdf,{}),null);
});
test('only the already matched single upload can provide a digest, without an extra read',async()=>{
 let reads=0; const records=[{report_upload:receipt}];
 const service={entities:{MonitoredOperation:{filter:async q=>{
   assert.equal(q['report_record.asset_id'],'asset');assert.equal(q['report_upload.file_uri'],'private');
   reads++;return records;}}},integrations:{Core:{CreateFileSignedUrl:async()=>({signed_url:'fixture'})}}};
 const scope={project:{id:'p',account_id:'a'},version:{id:'v'},entities:{ProjectAssetExport:{
  filter:async()=>[{id:'asset',file_uri:'private'}]}}};
 assert.deepEqual(await signIssuedDocumentRecord(service,scope,'asset',{withReceipt:true}),{...receipt,signed_url:'fixture'});
 assert.equal(reads,1); records.push(records[0]);
 await assert.rejects(signIssuedDocumentRecord(service,scope,'asset',{withReceipt:true}),{status:409});
});
