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
