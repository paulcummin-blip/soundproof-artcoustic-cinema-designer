import test from 'node:test';
import assert from 'node:assert/strict';
import { canRestoreReportIntent } from '../base44/shared/reportDesignIntent/reuseVerifiedIntent.js';
import { proposalEvidenceFingerprint } from '../base44/shared/proposalEvidence/proposalEvidenceBuilder.js';
const source = {engineeringFingerprint:'e',calculationFingerprint:'c',seatPriorityFingerprint:null};
const contract = {prompt_version:'p',contract_version:'c',brief:'two rows',evidence_pack:{pack_fingerprint:'pack',generated_at:'old',results:[94]}};
const saved = {status:'accepted',text:'The screen wall carries three identical loudspeakers for consistent dialogue. Both rows face the screen with the primary pair centred on the image.',
  generated_at:'old',input_fingerprint:proposalEvidenceFingerprint(contract),evidence_pack_fingerprint:'pack',
  prompt_version:'p',contract_version:'c',validator_fingerprint:'v',evidence_fingerprints:source,geometry_fingerprint:null,visual_fingerprint:null};
const current = {...contract,evidence_pack:{...contract.evidence_pack,generated_at:'new'}};
current.input_fingerprint=proposalEvidenceFingerprint(current);
test('only changing pack issuance time permits reuse',()=>{
  assert.ok(canRestoreReportIntent(saved,current,source,null,null,'v'));
  for (const args of [[{...saved,status:'rejected'},current,source,null,null,'v'],[saved,{...current,brief:'one row'},source,null,null,'v'],
    [saved,current,{...source,seatPriorityFingerprint:'moved'},null,null,'v'], [saved,current,source,'new',null,'v'],
    [saved,current,source,null,'new','v'],[saved,current,source,null,null,'new'],
    [saved,{...current,evidence_pack:{...current.evidence_pack,results:[93]}},source,null,null,'v']]) {
    assert.ok(!canRestoreReportIntent(...args));
  }
});
