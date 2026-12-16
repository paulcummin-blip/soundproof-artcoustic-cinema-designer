import test from 'node:test';
import assert from 'node:assert/strict';
import {draftSummaries} from '../base44/shared/sharedProposalDrafts.js';
import {readFileSync} from 'node:fs';

test('a shared draft link reveals only a scoped generated single design and navigation fields',()=>{
 const scope={viaShared:true,project:{id:'p',account_id:'a'},version:{id:'v'},
   shared:{grant:{active:true},pair:{editable:true}}};
 const allowed={id:'id',title:'Cinema',version_id:'v',project_id:'p',status:'edited'};
 const p={...allowed,selected_version_ids:['v'],account_id:'a',document_operation_id:'op',
   proposal_type:'system_summary',metadata:{brief_coverage_required:true},client_brief:'private',
   dealer_notes:'private',review_receipts:'private'};
 const other=[{project_id:'other'},{version_id:'v2'},{account_id:'other'},{selected_version_ids:['v','v2']},
   {document_operation_id:null},{metadata:{}},{proposal_type:'comparison'},{status:'generating'},
   {status:'draft'},{status:'archived'},{status:'issued'}].map(x=>({...p,...x}));
 assert.deepEqual(draftSummaries([p,...other],scope),[allowed]);
 assert.throws(()=>draftSummaries([p],{...scope,viaShared:false}),{status:403});
 scope.shared.grant.active=false;
 assert.throws(()=>draftSummaries([p],scope),{status:403});
});
test('shared asset views use scoped document reads and signing and omit delete',()=>{
 const read=name=>readFileSync('src/components/projectAssets/'+name,'utf8');
 const hook=read('useProjectWorkflowAssets.js');
 assert.match(hook,/if \(shared\) \{\s*const .*await readSharedLibrary/);
 assert.match(hook,/if \(!shared\) writeAssetsCache/);
 assert.match(hook,/!isSharedProject\(projectId\) \? readAssetsCache/);
 assert.match(read('ProjectAssetsSection.jsx'),/deleteButton=\{!record.sharedLibraryRecord/);
 assert.match(read('downloadProjectAssetsZip.js'),/record.sharedLibraryRecord\s*\? await signShared/);
});
