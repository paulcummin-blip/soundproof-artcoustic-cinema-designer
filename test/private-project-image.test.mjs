import test from 'node:test';
import assert from 'node:assert/strict';
import {projectImage} from '../base44/shared/privateProjectImage.js';
import {mediaType,withPrivatePhotos,encodePhoto,writerImage} from '../base44/shared/privatePhotoRead.js';
import {uploadPhoto,readPhoto,displayPhotos,releasePhotos,resolvePhotoLayout} from '../src/components/library/gallery/privateImage.js';
import {readFileSync} from 'node:fs';
const project_id='1'.repeat(24),asset_id='2'.repeat(24),key='3'.repeat(24);
const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,13,14]);
const ref='sp-photo:'+key+'.png';
const file=new File([bytes],'photo.png',{type:'image/png'});
const row={id:asset_id,project_id,account_id:'a',file_url:ref};
function setup(){
 const calls=[];
 const receipt={id:key,project_id,account_id:'a',mime:'image/png',size:bytes.length,file_uri:'private/fixture'};
 const binding={filter:async()=>[receipt],create:async r=>{calls.push(r);return {id:key}}};
 return {calls,receipt,input:{caller:{Project:{get:async()=>({id:project_id,account_id:'a'})},ProposalAsset:{filter:async()=>[row]}},
 service:{entities:{PrivateProjectImage:binding},integrations:{Core:{UploadPrivateFile:async()=>({file_uri:receipt.file_uri})}}},
 access:{allowed:true,capabilities:{soundProof:true},account:{id:'a'}},body:{action:'read',project_id,asset_id},
 load:async uri=>{calls.push(uri);return bytes}}};
}
test('upload binds to actual project, discards caller address and returns only a handle',async()=>{
 const {input,calls}=setup();const r=await projectImage({...input,file,body:{action:'upload',project_id,account_id:'b',file_uri:'wrong'}});
 assert.deepEqual(r,{reference:ref});assert.equal(calls[0].account_id,'a');assert.equal(calls[0].file_uri,'private/fixture');
});
test('no public upload fallback on failure',async()=>{
 await assert.rejects(uploadPhoto({functions:{invoke:async()=>({data:{reference:'https://public'}})}},project_id,file));
});
test('active content and disguised non-image files rejected',async()=>{
 const {input}=setup();assert.equal(mediaType(new TextEncoder().encode('<svg></svg>')),null);
 await assert.rejects(projectImage({...input,file:new File(['not png'],'test.png',{type:'image/png'}),body:{action:'upload',project_id}}),{imageStatus:415});
});
test('only exact stored binding loaded even with substitute locator',async()=>{
 const {input,calls}=setup();input.body.file_uri='other';assert.deepEqual((await projectImage(input)).bytes,bytes);assert.deepEqual(calls,['private/fixture']);
});
for(const [label,change] of [
 ['disabled access',i=>i.access.allowed=false],
 ['different dealer',i=>i.access.account.id='b'],
 ['other project ID',i=>i.body.project_id='4'.repeat(24)],
 ['other asset ID',i=>i.body.asset_id='4'.repeat(24)],
 ['wrong image account',i=>i.caller.ProposalAsset.filter=async()=>[{...row,account_id:'b'}]],
 ['no private upload receipt',i=>i.service.entities.PrivateProjectImage.filter=async()=>[]],
 ['public marketing asset',i=>i.caller.ProposalAsset.filter=async()=>[{...row,artcoustic_library_id:'lib'}]],
 ['forged binding',(_,r)=>r.project_id='b'],
 ['receipt from foreign account',(_,r)=>r.account_id='b'],
 ['mislabelled type',(_,r)=>r.mime='image/jpeg']
])test('refuse '+label+' before file access',async()=>{
 const {input,receipt,calls}=setup();change(input,receipt);
 await assert.rejects(projectImage(input));assert.equal(calls.length,0);
});
test('wrong bytes rejected',async()=>{const {input}=setup();input.load=async()=>bytes.slice(1);await assert.rejects(projectImage(input))});
test('receipt permissions restrict ordinary users',()=>{
 const schema=JSON.parse(readFileSync('base44/entities/PrivateProjectImage.jsonc'));
 for(const action of ['create','update','delete','read'])assert.deepEqual(schema.rls[action],{user_condition:{role:'admin'}});
});
test('public Artcoustic URL unchanged, saved private crop uses fresh in-memory image, original stays unchanged',async()=>{
 const api={functions:{invoke:async(name,q)=>{assert.deepEqual(q,{project_id,asset_id,action:'read'});return {data:{reference:ref,content:btoa(String.fromCharCode(...bytes)),mime:'image/png'}}}}};
 const brand={file_url:'https://example.test/brand.jpg',artcoustic_library_id:'library'};
 const photos=await displayPhotos(api,project_id,[row,brand]);assert.equal(photos[1],brand);assert.equal(row.file_url,ref);
 const layout=resolvePhotoLayout({cover:{id:row.id,source:'project',url:'old',zoom:2}},photos);
 assert.equal(layout.cover.zoom,2);assert.match(layout.cover.url,/^blob:/);assert.equal((await (await fetch(layout.cover.url)).blob()).size,bytes.length);
 releasePhotos(photos);await assert.rejects(fetch(layout.cover.url));
});
test('missing photo or unexpected response cannot revive a prior public link',async()=>{
 assert.throws(()=>resolvePhotoLayout({cover:{id:row.id,source:'project',url:'old'}},[]));
 await assert.rejects(readPhoto({functions:{invoke:async()=>({data:{reference:'wrong',content:'eA==',mime:'image/png'}})}},row));
});

test('writer resolves the selected photograph only in the outgoing call',async()=>{
 const project={id:project_id,account_id:'a'};
 const brand='https://example.test/product.jpg',request={file_urls:[brand,ref],prompt:'text'};
 const writer=Object.assign(async input=>input,{identity:{name:'test'},calls:[]});
 const invoke=withPrivatePhotos(writer,async(p,asset)=>{
  assert.equal(p,project);assert.equal(asset,row);return 'data:image/png;base64,'+encodePhoto(bytes);
 },project,[row],'v1');
 assert.equal(invoke.calls,writer.calls);assert.equal(invoke.identity,writer.identity);
 const result=await invoke(request);
 assert.equal(request.file_urls[1],ref);assert.equal(result.file_urls[0],brand);
 assert.equal(result.file_urls[1],'data:image/png;base64,'+Buffer.from(bytes).toString('base64'));
});
test('writer refuses an unavailable or ineligible photo before file access',async()=>{
 let calls=0;
 for(const asset of [{...row,scope:'version',version_id:'v2'},{...row,account_id:'b'},{...row,archived:true},{...row,usage:'do_not_use'},{...row,project_id:'other'}]){
  const invoke=withPrivatePhotos(()=>calls++,()=>calls++,{id:project_id,account_id:'a'},[asset],'v1');
  await assert.rejects(invoke({file_urls:[ref]}),{imageStatus:404});
 }
 assert.equal(calls,0);
});
test('writer checks private receipt and consumes a 60 second link without emitting it',async()=>{
 const {input,receipt}=setup();
 input.service.integrations.Core.CreateFileSignedUrl=async args=>{
   assert.deepEqual(args,{file_uri:receipt.file_uri,expires_in:60});
   return {signed_url:'data:image/png;base64,'+encodePhoto(bytes)};
 };
 const project={id:project_id,account_id:'a'};
 assert.equal(await writerImage(input.service,project,row),'data:image/png;base64,'+encodePhoto(bytes));
 receipt.account_id='b';
 await assert.rejects(writerImage(input.service,project,row),{imageStatus:404});
});
