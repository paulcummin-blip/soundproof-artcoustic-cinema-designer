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
    const work = () => documentTranslation({
      body, access, user, source, store: client.asServiceRole.entities,
      writer: () => writer,
      languageWriter: () => premiumWriter(globalThis.Deno?.env?.get('OPENAI_API_KEY'), { label: 'Document translator', authorship: false }),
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