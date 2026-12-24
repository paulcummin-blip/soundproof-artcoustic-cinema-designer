import test from 'node:test';
import assert from 'node:assert/strict';
import {translationPrompt, reviewPrompt} from '../base44/shared/international/documentTranslation/translationWriter.js';
import {validateTranslation} from '../base44/shared/international/documentTranslation/validateTranslation.js';
test('Writer and reviewer share the source separator rule',()=>{
  for (const make of [translationPrompt,reviewPrompt]){
    const prompt=make({locale:'da',items:[],terms:{}});
    assert.match(prompt,/British number formatting/);
    assert.match(prompt,/Flag any actual change in value or units/);
  }
});
test('Danish keeps the exact figures and rejects changed amounts',()=>{
  for(const [figure,changed] of [['3,180','3.180'],['0.75','0,75'],['3.8m','3.9m']]){
    const check=value=>validateTranslation({locale:'da',english:'The figure is '+figure,text:'Tallet er '+value});
    assert.deepEqual(check(figure),[]);
    assert.ok(check(changed).length);
  }
});
