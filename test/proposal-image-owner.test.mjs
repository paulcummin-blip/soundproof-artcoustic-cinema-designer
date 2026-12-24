import test from 'node:test';
import assert from 'node:assert/strict';
import {imageOwner} from '../src/components/library/gallery/imageOwner.js';
import {projectPhoto} from '../base44/shared/proposalApproval/projectPhoto.js';
import {buildLibraryAssetRecord} from '../src/components/library/gallery/artcousticLibraryAssetRecord.js';
import {readFileSync} from 'node:fs';
test('Both upload routes verify the parent before creating a record',()=>{
 const panel=readFileSync(new URL('../src/components/proposal/ProposalAssetsPanel.jsx',import.meta.url),'utf8');
 assert.equal(panel.match(/const accountId = await verifiedOwner\(\);\s+if \(!accountId\) return;/g)?.length,2);
 assert.ok(panel.includes('projectIdRef.current !== projectId'));
 const upload=panel.indexOf('await uploadPhoto(base44,projectId,file)');
 assert.ok(upload>panel.indexOf('await verifiedOwner()'));
 assert.ok(upload<panel.indexOf('await base44.entities.ProposalAsset.create(',upload));
 assert.doesNotMatch(panel,/Core\.Upload(Public)?File\(/);
});
test('Admin switches project, destination owns the new image',async()=>{
 for(const id of ['one','two']){
 const accountId=await imageOwner(id,async (key,options)=>{assert.equal(options.force,true);return {id:key,account_id:'owner-'+key}});
 const a=buildLibraryAssetRecord({image:{id:'i',file_url:'photo.png'},projectId:id,accountId,slot:'image_2',scope:'project'});
 assert.equal(a.account_id,'owner-'+id);
 assert.ok(projectPhoto({...a,id:'asset'},{project_id:id,account_id:'owner-'+id}));
 assert.equal(projectPhoto({...a,id:'asset'},{project_id:id,account_id:'operator'}),false);
 }
});
test('Unverified, wrong or inaccessible projects refuse before file upload',async()=>{
 for(const row of [null,{id:'p'},{id:'other',account_id:'x'}]) await assert.rejects(imageOwner('p',async()=>row));
 await assert.rejects(imageOwner('p',async()=>{throw new Error('offline')}));
});
test('Reusing or approving a PDF requires the same measured composition, including photo settings',()=>{
 const editor=readFileSync(new URL('../src/components/proposal/editor/ReviewStudio.jsx',import.meta.url),'utf8');
 assert.match(editor,/proof\?\.key===key && proof\.snapshot===book\.snapshot/);
 assert.match(editor,/if\(!proof\|\|proof.key!==key\|\|proof.snapshot!==book\?\.snapshot/);
 assert.match(editor,/context.coverImageUrl,images,versions/);
});
test('Copying accepted sections omits absent optional values and preserves real values',async()=>{
 const code=readFileSync(new URL('../base44/functions/duplicateProposal/entry.ts',import.meta.url),'utf8');
 const helper=code.slice(code.indexOf('function sanitiseSectionMetadata'),code.indexOf('function cloneValue'));
 const {clean}=await import('data:text/javascript,'+encodeURIComponent(code.match(/const TRANSIENT_METADATA_KEY = .*;/)[0]+helper+';export const clean=sanitiseSectionMetadata;'));
 assert.deepEqual(clean({comparison:null,highlight_rows:[{what_you_hear:null},{what_you_hear:'Clear dialogue'}],enabled:false,count:0}),{highlight_rows:[{},{what_you_hear:'Clear dialogue'}],enabled:false,count:0});
});
