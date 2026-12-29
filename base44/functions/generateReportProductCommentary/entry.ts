import { observeDocumentSpend, reportSpendIdentity, runtimeForSpend } from '../../shared/guardian/documentSpend.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { premiumWriter } from '../../shared/adiWriter/premiumWriter.js';
import { sharedReportNarrativeAccess } from '../../shared/sharedReportNarrativeAccess.js';
import { recordSystemIncident } from '../../shared/systemHealth/incidentRecorder.js';
import { writeProductCommentary } from '../../shared/reportDesignIntent/writeProductCommentary.js';

/**
 * ADI-WRITER-03B. The optional product explanations of a saved Technical Report.
 * One premium writing call and at most one bounded correction. A failure is a stated
 * outcome, never an error the report has to handle, and a low severity System Health
 * record naming the rule and the word that met it, never the passage.
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const { project_id, version_id } = body || {};
    if (!project_id || !version_id) return Response.json({ error: 'project_id and version_id are required.' }, { status: 400 });

    const accessContext = await resolveAccountAccess(base44, user);
    if (accessContext?.allowed !== true || accessContext.capabilities?.soundProof !== true) {
      return Response.json({ error: 'Sound Proof access is required to write a report narrative.' }, { status: 403 });
    }
    const accountId = accessContext.user?.account_id || accessContext.account?.id || null;
    const writer = premiumWriter(Deno.env.get('OPENAI_API_KEY'), { label: 'Product commentary writer', authorship: false });
    // Use one environment for usage and failure records. Report actions have no client environment selector.
    const reportEnvironment = runtimeForSpend(req);
    let spendSnapshot = null, spendProject = null;
    const result = await observeDocumentSpend(base44, writer, () => ({
      documentType: 'technical_report', identity: reportSpendIdentity(spendSnapshot), stage: 'product_commentary',
      projectId: project_id, versionId: version_id, accountId: spendProject?.account_id || accountId, testData:req, runtimeEnvironment: reportEnvironment,
    }), async () => writeProductCommentary({
      onSpendSnapshot: (snapshot, project) => { spendSnapshot = snapshot; spendProject = project; },
      entities: await sharedReportNarrativeAccess(base44, user, body, true),
      authorityEntities: base44.asServiceRole.entities,
      invokeLLM: writer,
      projectId: project_id, versionId: version_id, user,
      writerAccountId: accountId,
      isMasterAdmin: accessContext.isMasterAdmin === true,
      now: new Date().toISOString(),
    }));

    console.log(`[generateReportProductCommentary] ${result.outcome} project=${project_id} version=${version_id} reason=${result.reason || 'none'} correction=${result.correction || 'none'} counts=${JSON.stringify(result.counts || {})} provenance=${JSON.stringify(result.provenance || null)}`);
    const rules = (result.refusals || []).map((row) => `${row.subject}:${row.rule}${row.trigger ? ` ("${row.trigger}")` : ''}${row.correction ? ` [correction ${row.correction}]` : ''}`).join(', ');
    if (result.outcome === 'failed' || rules) {
      await recordSystemIncident(base44, {
        runtime_environment: reportEnvironment, component: 'report_generation', operation: 'generateReportProductCommentary', error_code: 'REPORT_PRODUCT_COMMENTARY_OMITTED',
        severity: 'low', account_id: accountId, project_id, version_id,
        diagnostic_summary: `Optional product explanations not used; the report kept its own wording. ${rules ? `Rules: ${rules}.` : `Reason: ${result.reason}.`}`,
        error_detail: result.reason || null, test_run_id: null, grouping_scope: result.reason || 'refused_wording',
      }).catch((error) => console.error(`[generateReportProductCommentary] incident not recorded: ${error?.message || error}`));
    }
    return Response.json({ ok: result.outcome === 'saved' || result.outcome === 'reused', outcome: result.outcome, reason: result.reason || null });
  } catch (error) {
    return Response.json({ error: error?.message || 'The product explanations could not be written.' }, { status: error.status || 500 });
  }
}