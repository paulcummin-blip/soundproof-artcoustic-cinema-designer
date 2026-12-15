import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {subscribeReportSourceStored,notifyReportSourceStored} from '../src/components/proposal/sourceAuthority/reportSourceSignal.js';

test('only concurrent exact report reads share work, never across a new snapshot or fence', async () => {
  const calls = [];
  let fence = 1;
  const source=readFileSync('src/components/report/sharedProjectReportRead.js','utf8')
    .replace(/^import .*$/gm,'').replaceAll('export ','');
  const read=new Function('subscribeReportSourceStored','getEngineeringReadScope','getEditingControlState','base44','invokePilotRequest',
    source+';return readSharedProjectReportRows;')(subscribeReportSourceStored,()=>1,()=>({fence}),{},
    ()=>new Promise(resolve=>calls.push(()=>resolve({data:{items:[1]}}))));
  const first=read('p','v');
  assert.equal(first,read('p','v'));
  calls[0]();
  assert.deepEqual(await first,[1]);
  const next=read('p','v');
  notifyReportSourceStored({projectId:'p',versionId:'v'});
  const fresh=read('p','v');
  calls[1]();
  await assert.rejects(next,/changed/);
  fence++;
  calls[2]();
  await assert.rejects(fresh,/changed/);
  assert.equal(calls.length,3);
});

test('controlled owners and recipients require a receipt and current authority for each upload, direct owners retain their route',async()=>{
  const source=readFileSync('src/components/library/issuedDocument/recordIssuedExport.js','utf8');
  for (const role of ['controlled owner','recipient','ordinary']) {
    let held=true, registration=0, receipt=0, mutations=0, phase;
    const entry={issued:{documentType:'speaker_design',projectId:'p',versionId:'v'}};
    const deps={
      peekPendingExport:()=>entry, updatePendingExport:(_,patch)=>Object.assign(entry,patch),
      isSharedProject:()=>role==='recipient', isGrantActive:()=>role==='controlled owner',
      getSaveMode:()=>role==='ordinary'?'direct':held?'server':'blocked',
      documentEditingFields:()=>held?{editing_session:'same',editing_fence:4}:{},
      base44:{functions:{invoke:()=>mutations++}},
      ensureReportRegistration:async()=>{registration++},
      reportUploadReceiptApi:({invoke})=>{receipt++;phase=invoke;return {create:invoke}},
      verifyStoredPdf:()=>{},saveIssuedArtifact:async()=>true,
    };
    const persist=new Function(...Object.keys(deps),source.slice(source.indexOf('async function persistHeldPdf'),source.indexOf('const awaitedSaves'))+
      ';return persistHeldPdf;')(...Object.values(deps));
    await persist('fixture');
    if(role==='ordinary'){assert.deepEqual([registration,receipt],[0,0]);continue}
    assert.deepEqual([registration,receipt],[1,1]);
    assert.equal(entry.issued.recordRecoveryVersion,1);
    await phase({action:'report_upload_prepare'});
    held=false;
    assert.throws(()=>phase({action:'report_record_put'}),/editing control/);
    assert.equal(mutations,1);
    await assert.rejects(persist('fixture'),/editing control/);
  }
});
