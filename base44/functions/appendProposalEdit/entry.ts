import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import {controlledReview} from '../../shared/controlledProposalReview.js';
import {resolveAccountAccess} from '../../shared/accountAccessAuthority.js';
import { observeDocumentSpend, proposalSpendIdentity, runtimeForSpend } from '../../shared/guardian/documentSpend.js';
import {readCompleteDocument,readProposalRecords} from '../../shared/proposalEdit/readCompleteDocument.js';
import {documentKey,alreadyIssued} from '../../shared/proposalApproval/documentDecision.js';
import {paragraphs,checkPassage,requestPassage} from '../../shared/proposalEdit/passageReview.js';
import { premiumWriter } from '../../shared/adiWriter/premiumWriter.js';
import { buildWritingProvenance } from '../../shared/adiWriter/writingProvenance.js';
import { createEditHistory } from '../../shared/proposalEdit/proposalEditRepository.js';
import { editEntityPayload } from '../../shared/proposalEdit/proposalEditEntity.js';
import {
  composeEditedSections,
  frozenProposalMode,
  generatedSectionsOf,
  resolveEditorLayer,
} from '../../shared/proposalEdit/proposalEditEditorModel.js';
import { plainIssues } from '../../shared/proposalEdit/proposalEditEditorCopy.js';
import { validateEditedCopy } from '../../shared/proposalEdit/proposalEditCopy.js';
import {
  EDIT_VALIDATION_MODE,
  conflictSummary,
  explainEditConflicts,
} from '../../shared/proposalEdit/editorialEditValidation.js';
import { EDIT_SOURCE, EDIT_SOURCES, EDIT_VALIDATION_STATUS } from '../../shared/proposalEdit/editStatuses.js';
import { applyProposalRevision } from '../../shared/proposalEdit/proposalRevisionHandoff.js';

/**
 * Append one edit of a proposal's generated copy — the only write path into the
 * edit layer.
 *
 * The designer submits wording, and nothing else. The copy is composed here from
 * the frozen records: the contract's nine sections in the contract's order, the
 * submitted wording for each, and the claim IDs the copy already stood on (the
 * union of the generated copy's and the edited copy's), so a save can neither
 * drop the evidence behind a section nor re-ground one from the browser.
 *
 * The composed copy is then validated by the store against the frozen GPT input
 * of generation it edits, by the same Phase 2 writer contract the GPT draft was
 * held to. The record's status is derived from that validation and is never
 * supplied by the caller, so an unchecked copy cannot be filed and an invalid one
 * cannot declare itself valid. An invalid copy is retained for review and is
 * blocked from issue, export, completion and sending by the same shared gate the
 * editor reads.
 *
 * Nothing is overwritten: each save, correction or revert appends a new
 * ProposalEdit record, and the generation record and every earlier edit are left
 * exactly as they were. A revert takes its sections from the copy being restored
 * — the original generated output or a stored valid edit — never from the caller.
 *
 * Reads and writes use the caller's own session, so an account can only ever edit
 * its own proposal's copy. A requested suggestion returns before the write path.
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { generation_id, drafts, edit_source, to_edit_id } = body || {};

    if (!generation_id) {
      return Response.json({ error: 'generation_id required' }, { status: 400 });
    }

    const source = EDIT_SOURCES.includes(edit_source) ? edit_source : EDIT_SOURCE.MANUAL;

    if(body.shared===true && (typeof generation_id!=='string'||!body.passage||source===EDIT_SOURCE.REVERT))
      return Response.json({error:'Select one passage in the proposal.'},{status:400});
    const access=await resolveAccountAccess(base44,user);
    const control=await controlledReview(base44,user,access,body);
    const records=control?.entities||base44.entities;
    const generationResult = await records.ProposalGeneration.filter({ generation_id });
    const generation = (Array.isArray(generationResult) ? generationResult : (generationResult?.items || []))[0];
    if (!generation) {
      return Response.json({ error: 'That generation attempt was not found.' }, { status: 404 });
    }

    const editResult = await records.ProposalEdit.filter({ generation_id });
    const storedEdits = Array.isArray(editResult) ? editResult : (editResult?.items || []);

    const single=body.passage;
    let scopedDrafts=drafts;

    if(generation.proposal_id){
      const p=await records.Proposal.get(generation.proposal_id);
      const project=p?.project_id ? await records.Project.get(p.project_id) : null;
      if(!access?.allowed||!access.capabilities?.soundProof||!project||(!control&&project.controlled_save)||project.account_id!==p.account_id||
        (!control && !access.isMasterAdmin && (!p.account_id||p.account_id!==(access.user?.account_id||access.account?.id)))||
        ['archived','issued','sent','accepted'].includes(p.status)||await alreadyIssued(base44,p))return Response.json({error:'This proposal is read-only.'},{status:403});
      if(single){
        const v=await readCompleteDocument(records,p);
        if(v.generation_id!==generation_id || await documentKey(p,v)!==body.revision || source===EDIT_SOURCE.REVERT)
          return Response.json({error:'The draft has changed. Reopen before editing.'},{status:409});
        const live=resolveEditorLayer({generationRecords:[generation],editRecords:storedEdits,proposalId:p.id});
        const field=live.export_sections?.find(x=>x.section===single.section);
        const parts=paragraphs(field?.text);
        const before=parts[single.index];
        if(!Number.isSafeInteger(single.index)||!field||!before||before!==single.before||single.section==='appendix_notes')
          return Response.json({error:'The passage changed. Reopen before editing.'},{status:409});
        const notes=[project.notes,...v.sections.map(s=>s.dealer_notes)].filter(Boolean);
        let replacement=single.text;
        if(body.suggest){
          if(checkPassage(before,before,notes))return Response.json({error:'Review this passage manually before requesting ADI.'},{status:422});
          let request;
          try{
            const input=generation.gpt_input;
            request=requestPassage(body.suggest,before,input?.editorial_brief?.client_brief||'',input?.evidence_pack?.options.map(o=>o.facts)||[],input?.clarification_answers?.design_rationale,
              // BRIEF-03: the installer direction frozen in the generation this passage was written
              // under. A generation made without comments carries none, and the live Project is never read.
              {instruction:body.instruction,answers:input?.clarification_answers?.answers,interpretation:input?.design_interpretation,installerDirection:input?.installer_direction});
          }catch(e){return Response.json({error:e.message},{status:422});}
          const writer=premiumWriter(Deno.env.get('OPENAI_API_KEY'));
          let result=null;
          // The saved wording is untouched whatever happens here: a failed request suggests nothing.
          try{
            const history=await readProposalRecords(records.ProposalGeneration,{proposal_id:p.id}).catch(()=>[generation]);
            result=await observeDocumentSpend(base44,writer,{
              documentType:'client_proposal', identity:proposalSpendIdentity(p,history,generation_id,null,generation_id),
              stage:'passage_rewrite',projectId:p.project_id,versionId:p.version_id,accountId:p.account_id,
              testData:req, runtimeEnvironment:runtimeForSpend(req,body),
            },()=>writer(request));
          }
          catch{return Response.json({error:'ADI could not suggest new wording just now. Your saved wording is unchanged. Please try again.'},{status:502});}
          finally{
            const input=generation.gpt_input;
            console.log('[writing provenance]',JSON.stringify(buildWritingProvenance({documentType:'client_proposal',operation:'passage_rewrite',writer,
              productGuidance:request.product_guidance,briefs:{client_brief:Boolean(input?.editorial_brief?.client_brief),installer_direction:input?.installer_direction?.supplied===true,
                designer_answers:Boolean(input?.clarification_answers?.design_rationale||input?.clarification_answers?.answers?.length)},outcome:result?'returned':'refused'})));
          }
          replacement=result?.text?.trim();
        }
        const issue=checkPassage(before,replacement,notes,{introducesNothing:Boolean(body.suggest)});
        if(issue)return Response.json({error:issue},{status:422});
        parts[single.index]=replacement.trim();
        scopedDrafts={[single.section]:parts.join('\n\n')};
        if(body.suggest){
          // ADI's suggestion is held to the complete current writing authority, on the
          // changed paragraph only. Accepting it afterwards is a save under the same
          // factual rules as any dealer edit, so it cannot fail on the older draft.
          const proposed=composeEditedSections({generatedSections:generatedSectionsOf(generation),currentSections:live.export_sections||[],drafts:scopedDrafts});
          const checked=validateEditedCopy({generation,editedSections:proposed,validation:{mode:EDIT_VALIDATION_MODE.FULL,baseSections:live.export_sections||[]}});
          if(!checked.valid){
            const conflicts=explainEditConflicts({violations:checked.violations,generation,proposalMode:frozenProposalMode(generation)});
            return Response.json({error:`ADI's suggestion was not used. ${conflictSummary(conflicts)}`,issues:conflicts},{status:422});
          }
          if(control)await control.current();
          return Response.json({text:replacement});
        }

      }
    }else if(single)return Response.json({error:'A saved proposal is required.'},{status:409});
    const history = createEditHistory({ records: storedEdits, generations: [generation] });

    const editedBy = user.full_name || user.email || 'Unknown user';
    const editedAt = new Date().toISOString();

    let record = null;
    try {
      if (source === EDIT_SOURCE.REVERT) {
        record = history.appendRevert({
          generationId: generation_id,
          toEditId: to_edit_id ?? null,
          editedBy,
          editedAt,
        });
      } else {
        // Compose from the records: the copy the designer was looking at is the
        // renderable copy, and its grounding is carried, never accepted.
        const currentCopy = resolveEditorLayer({
          generationRecords: [generation],
          editRecords: storedEdits,
          proposalId: generation.proposal_id ?? null,
          draftProposalId: generation.draft_proposal_id ?? null,
        });

        const editedSections = composeEditedSections({
          generatedSections: generatedSectionsOf(generation),
          currentSections: currentCopy.export_sections || [],
          drafts:scopedDrafts,
        });

        // A dealer's wording is judged for factual accuracy and document structure,
        // not against the writer's own style contract, and only where it changed.
        record = history.appendEdit({
          generationId: generation_id,
          editedSections,
          editedBy,
          editedAt,
          judge: { mode: EDIT_VALIDATION_MODE.DEALER, baseSections: currentCopy.export_sections || [] },
        });
      }
    } catch (writeError) {
      const message = writeError?.message || 'The edit could not be saved.';
      const alreadyStored = /already stored/.test(message);
      return Response.json({ error: message }, { status: alreadyStored ? 409 : 400 });
    }

    if(single&&record.validation_status!==EDIT_VALIDATION_STATUS.VALID){
      const conflicts=explainEditConflicts({violations:record.validation_errors,generation,proposalMode:frozenProposalMode(generation)});
      return Response.json({error:conflictSummary(conflicts),issues:conflicts},{status:422});
    }
    const created = await records.ProposalEdit.create(
      editEntityPayload({ record, accountId: generation.account_id ?? null }),
    );

    // A validated edit is the page revision immediately. The editor, approval
    // state and export validator therefore cannot observe different copies.
    if (record.validation_status === EDIT_VALIDATION_STATUS.VALID && generation.proposal_id) {
      await applyProposalRevision({
        entities: records,
        proposalId: generation.proposal_id,
        sections: record.edited_sections,
        mode: frozenProposalMode(generation),
        generationId: generation.generation_id,
        editId: record.edit_id,
        appliedAt: record.edited_at || new Date().toISOString(),
        source: record.edit_source || 'manual',
        changedWriterSection:single?.section||null,
      });
      const proposal = await records.Proposal.get(generation.proposal_id).catch(() => null);
      if (String(proposal?.status || '').toLowerCase() === 'generated') {
        await records.Proposal.update(generation.proposal_id, { status: 'edited' });
      }
    }

    return Response.json({
      ok: true,
      edit_id: record.edit_id,
      edit_number: record.edit_number,
      edit_source: record.edit_source,
      validation_status: record.validation_status,
      valid: record.validation_status === EDIT_VALIDATION_STATUS.VALID,
      validation_errors: record.validation_errors,
      // The reasons as the designer reads them. The codes, rule IDs and section
      // IDs the validation filed stay in validation_errors, which is the record's
      // own evidence and is never rendered as it was filed.
      plain_issues: plainIssues(record.validation_errors, frozenProposalMode(generation)),
      edited_at: record.edited_at,
      ...(single?{}:{record: created}),
    });
  } catch (error) {
    if(error?.status)return Response.json({error:error.status===403?'Editing control is required.':'Check the latest saved proposal before continuing.'},{status:error.status});
    return Response.json({ error: error?.message || 'The edit could not be saved.' }, { status: 500 });
  }
}