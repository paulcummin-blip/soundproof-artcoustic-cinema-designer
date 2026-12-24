import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visiblePhotoCaption as show} from '../src/components/proposal/images/visiblePhotoCaption.js';
test('Suppress generic product credit, keep installer text',()=>{
 assert.equal(show('Artcoustic product photography'),'');
 assert.equal(show('Front view · Artcoustic product photography'),'Front view');
});
test('Preserve model, custom captions and room identification',()=>{
 for(const label of ['Artcoustic Q4-3','Front view','Illustrative installation image, not this client’s room',null])assert.equal(show(label),label);
});
