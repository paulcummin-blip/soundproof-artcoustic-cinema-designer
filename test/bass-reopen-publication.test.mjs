import test from 'node:test';
import assert from 'node:assert/strict';
import { bassDisplayEngineeringFingerprint } from '../src/components/engineering/autoPublicationDecision.js';

function fixture(){
  const currentIdentity={hydrated:true,bassFingerprint:'bass',inputsFingerprint:'design',reportFactsFingerprint:'facts'};
  return {fingerprint:'derived',bassFingerprint:'bass',preflight:{ready:true},
    reopen:{publicationKey:'p::v::derived',prior:'canonical',currentIdentity},
    durable:{status:'published',readState:'success',acknowledgement:{complete:true,durably_published:true},
      version:{id:'v',published_fingerprint:'canonical'},
      publication:{engineering_fingerprint:'canonical',report_snapshot:{report_project:{project_id:'p',version_id:'v'}},
        provenance:{engineering_inputs_fingerprint:'design',report_facts_fingerprint:'facts',bass_fingerprint:'bass'}}}};
}
const ack={status:'acknowledged',fingerprint:'canonical'};
const read=(input,attempt=ack)=>bassDisplayEngineeringFingerprint(input,attempt,'p','v');
test('unchanged reopen binds only the display to the verified prior',()=>{
  const p=fixture();
  assert.equal(read(p),'canonical');
  assert.equal(p.fingerprint,'derived');
  assert.equal(read(p,{...ack,status:'queued'}),'derived');
  assert.equal(read(p,{...ack,fingerprint:'old'}),'derived');
});
test('a receipt cannot excuse a different design, target, context, incomplete read or stale stamp',()=>{
  const cases=[p=>p.reopen=null,p=>p.preflight.ready=false,p=>p.reopen.currentIdentity.hydrated=false,
    p=>p.reopen.currentIdentity.inputsFingerprint='different',p=>p.reopen.currentIdentity.reportFactsFingerprint='changed',
    p=>p.bassFingerprint='new',p=>p.reopen.publicationKey='p::v::old',p=>p.durable.readState='failed',
    p=>p.durable.version.id='wrong',p=>p.durable.publication.report_snapshot.report_project.project_id='wrong',
    p=>p.durable.acknowledgement.complete=false,p=>p.durable.version.published_fingerprint='other',
    p=>p.durable.publication.provenance.bass_fingerprint='old'];
  for (const mutate of cases) {const p=fixture();mutate(p);assert.equal(read(p),'derived',String(mutate))}
});

