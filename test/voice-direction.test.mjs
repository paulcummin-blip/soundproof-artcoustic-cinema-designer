import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scanProse} from '../base44/shared/proposalWriter/writerProseScanner.js';
import {packVocabulary} from '../base44/shared/proposalWriter/writerVocabulary.js';
function issues(text,mode='single',section='timbre_matching'){
 const evidence_pack={mode,options:[]};
 return scanProse({input:{evidence_pack},vocabulary:packVocabulary(evidence_pack),section,text,claimKinds:['scoped_result']}).map(v=>v.detail);
}
const voice='As one loudspeaker hands a voice on to the next, the aim is for its direction to change while the familiar qualities of the voice remain recognisable.';

const reason='change_claim_not_supported_by_the_cited_claims';
test('the direction of a voice in one design is a listening aim',()=>assert.deepEqual(issues(voice),[]));
test('equipment changes still need evidence, even beside the voice aim',()=>{
 for(const t of ['The loudspeaker package changes.',voice+' The loudspeaker package changes.',voice.replace('recognisable.', 'recognisable and the screen size changes.')])
   assert.ok(issues(t).includes(reason),t);
 assert.ok(issues(voice,'comparison').includes(reason));
 assert.ok(issues('The aim is for the loudspeaker direction to change.').includes(reason));
});
