import {testSpendEnabled,estimateDocumentSpend,referenceFx} from '../../shared/guardian/documentSpend.js';
import {outputAllowance} from '../../shared/guardian/documentBudget.js';
import {buildMaster} from '../../shared/international/documentTranslation/documentSource.js';
import {readTerminology} from '../../shared/international/archive.js';
import {translationPlan} from '../../shared/international/documentTranslation/reuse.js';
import {planBatches} from '../../shared/international/documentTranslation/service.js';
import {translateBatch} from '../../shared/international/documentTranslation/translationWriter.js';
import {validateTranslation} from '../../shared/international/documentTranslation/validateTranslation.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { BudgetStop } from '../../shared/guardian/documentBudget.js';
import { translationLocale } from '../../shared/international/documentTranslation/languages.js';
import { observeDocumentSpend, runtimeForSpend } from '../../shared/guardian/documentSpend.js';
import { premiumWriter } from '../../shared/adiWriter/premiumWriter.js';
import { TranslationError, readDocumentSource } from '../../shared/international/documentTranslation/documentSource.js';
import { documentTranslation } from '../../shared/international/documentTranslation/service.js';

/**
 * ADI-INT-02. Translations of an accepted Technical Report or Client Proposal.
 * Translation and review use the same protected source number format (writer v2).
 * The English document is read with the caller's own access and is never written. Only
 * the append-only translation and terminology records are, through the service role.
 */
export default async function(req: Request) {
  let stage = 'authorisation';
  try {
    const client = createClientFromRequest(req);
    const user = await client.auth.me();
    if (!user?.id) return Response.json({ error: 'Sign in required.' }, { status: 401 });
    const access = await resolveAccountAccess(client, user);
    if (access?.allowed !== true || access.capabilities?.soundProof !== true) {
      return Response.json({ error: 'Sound Proof access is required.' }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const documentAction = !['languages', 'terms', 'save_terms'].includes(body.action);
    stage = 'english-source';
    const source = documentAction ? await readDocumentSource({
      type: body.type, projectId: body.project_id, versionId: body.version_id, proposalId: body.proposal_id,
      caller: client.entities, access,
      readApproval: async (proposal_id: string) => (await client.functions.invoke('readProposalEditLayer', { proposal_id }))?.data?.layer,
    }) : null;
    stage = documentAction ? 'document' : 'languages-or-terms';
    const writer = premiumWriter(globalThis.Deno?.env?.get('OPENAI_API_KEY'), { label: 'Document translator', authorship: false });
    if (body.action==='estimate' && access.isMasterAdmin===true) {
      // Confirm both service-only stores are available without touching spend or taking a hold.
      const tables=client.asServiceRole.entities;
      await Promise.all([tables.DocumentCostHold.filter({document_key:'readiness'},'created_date',1),
        tables.DocumentApiSpend.filter({document_key:'readiness'},'created_date',1)]);
    }
    if(body.action==='costTrial'){
      const deny=(message)=>{throw new TranslationError(409,message)};
      if(!testSpendEnabled(req)||access.isMasterAdmin!==true||source?.projectId!=='6b316007e6f92d0fcf94ab4f'||source.versionId!=='6b33c80eb91775180b227712'||body.locale!=='da')deny('QA Test Data only');
      const store=client.asServiceRole.entities, locale='da', identities=source.identities;
      const accepted=await documentTranslation({body:{...body,action:'export'},access,user,source,store,writer:()=>writer});
      const master=await buildMaster(source,accepted.english);
      const {revision,terms}=await readTerminology(store,locale);
      const plan=await translationPlan({master,store,user,locale,revision,terms,identities,planBatches,referenceOnly:true,readParts:async(_key,n)=>Array(n).fill(null)});
      const type=source.type, tech=type==='technical', index=body.index;
      if(!['technical','proposal'].includes(type)||plan.cost.reused!==(tech?376:44)||plan.cost.estimated_pence!==(tech?26:16)||!Number.isInteger(index)||index<0||!plan.batches[index])deny('Unexpected QA plan');
      const fx=referenceFx(Deno.env.get('SOUND_PROOF_USD_TO_GBP'));
      const load=async()=>{const rows=await store.DocumentApiSpend.filter({project_id:source.projectId,runtime_environment:'preview'},'-created_date',500);
        if(!Array.isArray(rows)||rows.length>=500)deny('Usage missing');
        return rows.filter(row=>row.stage?.startsWith('cost02_trial_'));};
      const money=rows=>{const r=estimateDocumentSpend(rows,fx);if(!r.complete)deny('Usage incomplete');return r.estimated_pence};
      const summary=rows=>({pence:money(rows).toFixed(3),calls:rows.flatMap(r=>r.calls).length,output:rows.flatMap(r=>r.calls).reduce((n,c)=>n+c.usage.output_tokens,0),input:rows.flatMap(r=>r.calls).reduce((n,c)=>n+c.usage.input_tokens,0)});
      const prefix='cost02_trial_'+type+'_';
      const status=async()=>{const rows=await load();return {combined:summary(rows),document:summary(rows.filter(r=>r.stage.startsWith(prefix))),parts:plan.batches.length,completed:rows.filter(r=>r.stage.startsWith(prefix)).length}};
      if(body.inspect===true)return Response.json(await status());
      const result=await observeDocumentSpend(client,writer,{documentType:tech?'technical_report':'client_proposal',identity:['qa-cost02-danish',source.id],stage:prefix+index,projectId:source.projectId,versionId:source.versionId,accountId:source.accountId,testData:req,runtimeEnvironment:'preview'},async()=>{
        await writer.budgetCheck(0);
        const rows=await load();
        if(rows.some(r=>r.stage===prefix+index)||rows.filter(r=>r.stage.startsWith(prefix)).length!==index||(!tech&&rows.some(r=>r.stage.startsWith('cost02_trial_technical'))))deny('Already attempted or out of sequence.');
        const remaining=47.5-money(rows);
        if(remaining<=0) deny("Trial limit reached");
        const writerBase=writer.reserveBudget;
        writer.reserveBudget=async details=>{
          const first=await writerBase(details);
          return Math.min(first,await outputAllowance({...details,request:{...details.request,max_output_tokens:first},fx,remaining:remaining-money([{calls:writer.calls}])}));
        };
        const items=plan.batches[index];
        const fresh=await translateBatch({write:writer,items,locale,terms,identities,document:type});
        const faults=items.flatMap(({id,english})=>[...validateTranslation({english,text:fresh.sections[id],locale,terms,identities}),...(fresh.review[id]||[])]);
        return {count:items.length,issues:faults.slice(0,6),totalIssues:faults.length};
      });
      return Response.json({...result,...await status()});
    }
    const work = () => documentTranslation({
      body, access, user, source, store: client.asServiceRole.entities,
      writer: () => writer,
    });
    const result = source ? await observeDocumentSpend(client, writer, {
      documentType:source.type === 'technical' ? 'technical_report' : 'client_proposal',
      identity:['translation',source.id,source.revision,translationLocale(body.locale).toLowerCase()],
      stage:'translation',projectId:source.projectId,versionId:source.versionId,accountId:source.accountId,
      testData:req, runtimeEnvironment:runtimeForSpend(req),
    }, work) : await work();
    return Response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (error instanceof TranslationError || error instanceof BudgetStop) return Response.json({ error: message }, { status: error.status });
    if (/^(Invalid locale|Unknown language|Unsupported document language|Original is immutable)$/.test(message)) {
      return Response.json({ error: 'Documents cannot be issued in that language yet.' }, { status: 400 });
    }
    console.error(`[documentTranslation] stage=${stage} error=${error instanceof Error ? error.name : 'unknown'}`);
    if (message === 'Translation history unavailable') return Response.json({ error: 'The translation history could not be read. Try again before creating a translation.' }, { status: 503 });
    const provider = /^(Document translator unavailable|Unexpected document translator)/.test(message);
    return Response.json({ error: provider ? 'The translation service did not answer. Finished parts are kept. Try again.' : 'The translation could not be completed.' },
      { status: provider ? 503 : 500 });
  }
}