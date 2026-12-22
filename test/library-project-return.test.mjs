import test from 'node:test';
import assert from 'node:assert/strict';
import {imageLibraryPath,libraryReturnPath} from '../src/components/library/libraryNavigation.js';
test('Manage Images returns to the same project documents, independently of image scope',()=>{
 const params=new URL(imageLibraryPath('a&b'),'https://example.org').searchParams;
 assert.equal(params.get('tab'),'images');
 params.set('versionId','other');
 assert.equal(libraryReturnPath('a&b',params),'/RoomDesigner?project=a%26b#documents-assets');
 assert.equal(libraryReturnPath('current',params),'/RoomDesigner?project=current');
});
test('direct library arrival uses the open project or project list',()=>{
 assert.equal(libraryReturnPath('p',new URLSearchParams()),'/RoomDesigner?project=p');
 assert.equal(libraryReturnPath(null,new URLSearchParams()),'/Projects');
});
import {imageDestination} from '../src/components/library/libraryNavigation.js';
import {groupImagesByScope} from '../src/components/library/imageScopeAuthority.js';
test('one project, shared plan, TV, projector and drop-down screen remain separate',()=>{
 const versions=['TV','Projector','Screen'].map(id=>({id}));
 const groups=[{key:'project',scope:'project',versionId:null},...versions.map(({id})=>({key:'version:'+id,scope:'version',versionId:id}))];
 const params=new URL(imageLibraryPath('A','Projector'),'https://example.org').searchParams;
 const assets=groups.map(({key},i)=>{
   const destination=imageDestination(groups,key,versions);
   return {id:i,scope:destination.scope,version_id:destination.versionId};
 });
 assert.equal(imageDestination(groups,'all',versions),undefined);
 assert.equal(imageDestination(groups,'version:TV',[{id:'Other project'}]),undefined);
 const grouped=groupImagesByScope(assets);
 assert.deepEqual(grouped.project.map(a=>a.id),[0]);
 assert.deepEqual(grouped.versions.map(g=>[g.versionId,g.assets[0].id]),[['TV',1],['Projector',2],['Screen',3]]);
 assert.equal(params.get('originVersion'),'Projector');
 assert.equal(libraryReturnPath('A',params),'/RoomDesigner?project=A#documents-assets');
});
