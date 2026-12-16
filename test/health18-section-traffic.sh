#!/usr/bin/env bash
# Real controlled document adapter on fixture entities. Compare the superseded
# placeholder sequence with the same finished proposal in a single section pass.
set -euo pipefail
cd "$(dirname "$0")/.."
(sed '/^  const generation = await sharedProposalGenerationAccess/,$d;s|\.\./base44|./base44|g;s|\.\./src|./src|g;s|./fixtures/reportEngineeringPublication|./test/fixtures/reportEngineeringPublication|g' test/share02k-project-level-sharing.test.mjs
cat <<'CHECK'
  const {resolveSections}=await import('./base44/shared/proposalGenerationPrompts.js');
  const {resolveSectionTitle}=await import('./base44/shared/systemDesignSummarySections.js');
  const defs=resolveSections('system_summary').map((s,i)=>({section_type:s.type,section_key:s.key,account_id:CR,
    title:resolveSectionTitle(s.type,s.title,'system_summary'),order_index:i,is_enabled:true,locked:false,body:'',dealer_notes:''}));
  assert.equal(defs.length,9);
  const edits=row=>row.section_type==='presented_options'?{is_enabled:false}:
    ['cover','room_images'].includes(row.section_type)?null:{body:'Validated fixture '+row.section_type};
  let reads=0,writes=0;
  for(const t of Object.values(db))for(const method of ['filter','create','updateMany']){
    const original=t[method]; if(!original) continue;
    t[method]=async(...args)=>{method==='filter'?reads++:writes++;return original(...args)};
  }
  let before,expected;
  for(const mode of ['two-pass','one-pass','revoked','changed-context','expired','changed-version']){
    reads=writes=0;
    const access=await sharedProposalGenerationAccess(caller,PAUL_U,body);
    access.expectSections(defs);
    const p=await access.entities.Proposal.create({status:'generating'});
    const rows=defs.map(r=>({...r,proposal_id:p.id}));
    let initial;
    if(mode==='two-pass') initial=await access.entities.ProposalSection.bulkCreate(rows);
    const start=reads;
    await access.entities.ProposalGeneration.create({proposal_id:p.id});
    if(mode==='two-pass') {
      for(const row of initial) if(edits(row)) await access.entities.ProposalSection.update(row.id,edits(row));
    } else if(mode==='one-pass') {
      await access.saveSections(rows,edits);
    } else {
      const versionTime=version.updated_date,holder=fixtureGrant.holder,rev=context.updated_date;
      const initialCreate=db.ProposalSection.create;
      db.ProposalSection.create=async row=>{
        const stored=await initialCreate(row);
        if(mode==='revoked') fixtureGrant.active=false;
        if(mode==='expired') fixtureGrant.holder={...holder,expiresAt:0};
        if(mode==='changed-context') context.updated_date='2026-12-13T01:00:00.000Z';
        if(mode==='changed-version') version.updated_date='2026-12-13T01:00:00.000Z';
        return stored;
      };
      await assert.rejects(access.saveSections(rows,edits),e=>[403,409].includes(e.status),mode);
      assert.equal(db.ProposalSection.rows.filter(r=>r.proposal_id===p.id).length,1);
      fixtureGrant.active=true;fixtureGrant.holder=holder;context.updated_date=rev;version.updated_date=versionTime;
      db.ProposalSection.create=initialCreate;
      assert.equal(fixtureGrant.pending,null);console.log('Protected:',mode);
      continue;
    }
    await access.entities.Proposal.update(p.id,{status:'generated'});
    const result=db.ProposalSection.rows.filter(r=>r.proposal_id===p.id).map(r=>[r.section_type,r.body,r.is_enabled]);
    assert.equal(result.length,9);assert.equal(fixtureGrant.pending,null);
    console.log(mode,'reads',reads,'writes',writes,'pre-writer reads',start);
    if(mode==='two-pass'){before=reads;expected=result}
    else {assert.deepEqual(result,expected);assert.ok(reads<before*0.65)}
  }
} finally {if(previousDeno===undefined)delete globalThis.Deno;else globalThis.Deno=previousDeno}
CHECK
) | node --experimental-loader ./test/_alias-loader.mjs --input-type=module
