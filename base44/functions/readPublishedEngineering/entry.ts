import { auditPublicationContract } from '../../shared/engineeringPublicationContract.js';
import { matchesSelectionInputs, resolvesSelection, hasSelectedBassEvidence } from '../../shared/publicationSelectionIdentity.js';
import { restorePublicationBassGraphEvidence } from '../../shared/bassEvidencePublication.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { assertCapability, resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import {
  loadOwnedProjectVersion,
  loadCacheRecord,
  findPublication,
  cleanPublicationForResponse,
} from '../../shared/publishedEngineeringAuthority.js';
import { auditEngineeringPublication } from '../../shared/publicationGateAuthority.js';
import { resolveSharedEvidenceRead } from '../../shared/sharedProjectAuthority.js';
import { cacheMatchesSharedIdentity } from '../../shared/sharedEngineeringEvidence.js';

/**
 * readPublishedEngineering
 * ------------------------
 * Reads the current Published Engineering result for a project version.
 *
 * The fingerprint is resolved in this order:
 *   1. Explicit `engineering_fingerprint` in the request body (if provided).
 *   2. ProjectVersion.published_fingerprint (the current publication pointer).
 *
 * If no fingerprint is available, returns { publication: null, status: 'not_calculated' }.
 * If a fingerprint is available but no matching publication exists in the cache,
 * returns { publication: null, status: 'stale' }.
 *
 * Input:
 *   { project_id, version_id, engineering_fingerprint? }
 *
 * Response:
 *   { publication, status, version: { published_fingerprint, published_at, ... } }
 *
 *   status: 'published' | 'not_calculated' | 'stale'
 */
export default async function(req) {
  let stage = 'account';
  const unavailable = (upstream, status=503) => {
    const code=Number(upstream);
    const upstream_status=Number.isInteger(code) && code>=400 && code<=599 ? code : null;
    console.warn('engineering_read',{stage,status,upstream_status});
    return Response.json({error:'VERIFICATION_UNAVAILABLE',stage,upstream_status},{status});
  };
  try {
    const base44 = createClientFromRequest(req);
    const sessionUser = await base44.auth.me();
    if (!sessionUser) {
      return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
    }

    const access = await resolveAccountAccess(base44, sessionUser);
    try {
      assertCapability(access, 'soundProof');
    } catch {
      return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    let body = {};
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }

    const projectId = String(body?.project_id || '').trim();
    const versionId = String(body?.version_id || '').trim();
    const explicitFingerprint = body?.engineering_fingerprint
      ? String(body.engineering_fingerprint).trim()
      : null;

    if (!projectId || !versionId) {
      return Response.json({ error: 'INVALID_REQUEST', message: 'project_id and version_id are required.' }, { status: 400 });
    }

    const service = base44.asServiceRole;

    // Load + verify ownership
    let version;
    let project;
    let sharedRead = false;
    stage='design';
    try {
      ({ project, version } = await loadOwnedProjectVersion(
        service, projectId, versionId, access,
      ));
    } catch (err) {
      const code = err?.code || 'OWNERSHIP_FAILED';
      // SHARE-02Q1: a non-owner may read only through the project-level sharing
      // authority (active grant, exact project/version/owner account).
      if (code === 'FORBIDDEN') {
        stage='shared_access';
        const read = await resolveSharedEvidenceRead(service.entities, sessionUser, projectId, versionId);
        if (read.status === 'unavailable') return unavailable(read.upstream_status);
        const shared = read.scope;
        if (shared) {
          project = shared.project;
          version = shared.version;
          sharedRead = true;
        }
      }
      if (!sharedRead) {
        const status = code === 'FORBIDDEN' ? 403 : code === 'PROJECT_NOT_FOUND' || code === 'VERSION_NOT_FOUND' ? 404 : 500;
        if(status===500)return unavailable(err?.response?.status ?? err?.status,500);
        return Response.json({ error: code }, { status });
      }
    }

    // Resolve the fingerprint: explicit > version pointer
    const fingerprint = explicitFingerprint || version.published_fingerprint || null;

    // The acknowledgement travels with every read, so a report gate decides from
    // the durable authority itself rather than inferring from a browser store.
    const notPublished = auditEngineeringPublication(null, { expectedFingerprint: null });
    const acknowledgementFor = (audit) => ({
      status: audit.status,
      durably_published: audit.durablyPublished === true,
      complete: audit.complete === true,
      fingerprint_matches: audit.fingerprintMatches === true,
      missing: audit.missing,
    });

    if (!fingerprint) {
      return Response.json({
        publication: null,
        status: 'not_calculated',
        version: {
          id: version.id,
          version_name: version.version_name || null,
          published_fingerprint: version.published_fingerprint || null,
          revision: version.updated_date ?? null,
          published_at: version.published_at || null,
        },
        acknowledgement: acknowledgementFor(notPublished),
      });
    }

    // Load the cache record and find the publication
    stage='evidence';
    const cacheRecord = await loadCacheRecord(service, projectId, versionId,
      ['id','project_id','account_id','version_id','current_fingerprint','completed_by_fingerprint','engineering_publications']);
    if (sharedRead && !cacheMatchesSharedIdentity(cacheRecord, project, version)) {
      return Response.json({ error: 'EVIDENCE_CONFLICT' }, { status: 409 });
    }
    const publication = findPublication(cacheRecord, fingerprint);

    if (!publication || (!explicitFingerprint && !resolvesSelection(project,version,cacheRecord,publication))) {
      if(publication && access.isMasterAdmin && projectId==='6b2c6dab3629e02b9abacbbc'){
        for(const name of ['ProjectAssetExport','ProposalAsset','ReportSnapshot','ProjectVersion','ProjectAnalysisCache']){
          const rows=await service.entities[name].filter({project_id:projectId},'-created_date',25,0,['id','account_id','version_id','updated_date']);
          console.warn('HEALTH-23 '+name,JSON.stringify(rows.map(r=>[r.id,r.account_id,r.version_id,r.updated_date])));
        }
        const frozen=publication.report_snapshot?.report_project;
        console.warn('HEALTH-23 selection',JSON.stringify({
          projectId,versionId,
          cacheProject:cacheRecord.project_id===project.id, cacheVersion:cacheRecord.version_id===version.id,
          versionOwner:version.account_id===project.account_id, cacheOwner:cacheRecord.account_id===project.account_id,
          cacheMatchesVersion:cacheRecord.account_id===version.account_id, frozenOwner:frozen?.account_id===project.account_id,
          fp:version.published_fingerprint, frozenAccount:frozen?.account_id,master:access.isMasterAdmin, projectOwner:project.account_id, resultOwner:cacheRecord.account_id, versionAccount:version.account_id,
          cacheId:cacheRecord.id, created:project.created_date,
          time:publication.published_at===version.published_at,
          fingerprint:publication.engineering_fingerprint===version.published_fingerprint,
          scope:cacheRecord.version_id===version.id && cacheRecord.project_id===project.id && (!cacheRecord.account_id||cacheRecord.account_id===project.account_id),
          project:frozen?.project_id===project.id,version:frozen?.version_id===version.id,
          inputs:matchesSelectionInputs(project,version,publication),
          bassPointer:!cacheRecord.current_fingerprint||cacheRecord.current_fingerprint===publication.provenance?.bass_fingerprint,
          bass:hasSelectedBassEvidence(cacheRecord,publication),
          invalid:auditPublicationContract(publication).missing.slice(0,3)
        }));
      }
      // Fingerprint is set on the version but no matching publication exists
      // in the cache — the publication is stale or the cache was cleared.
      return Response.json({
        publication: null,
        status: 'stale',
        evidence_state: !publication ? 'missing' :
          (publication.publication_contract_version>=2 && !matchesSelectionInputs(project,version,publication))
            ? 'design_changed' : 'selection_conflict',
        version: {
          id: version.id,
          version_name: version.version_name || null,
          published_fingerprint: version.published_fingerprint || null,
          revision: version.updated_date ?? null,
          published_at: version.published_at || null,
        },
        acknowledgement: acknowledgementFor(notPublished),
      });
    }

    stage='verification';
    const audit = auditEngineeringPublication(publication, {
      // The fingerprint THIS read resolved is the authority the publication must
      // match. A read with no explicit fingerprint resolves the version pointer
      // and is audited against it exactly as before; an explicit fingerprint (a
      // saved report reading its own recorded publication) is audited against
      // itself, so a report whose design has since moved on still reads the
      // immutable publication it was generated from.
      expectedFingerprint: fingerprint,
      project,
      bassAuthorityAvailable: Object.keys(cacheRecord?.completed_by_fingerprint || {}).length > 0,
    });

    if (!explicitFingerprint && !audit.durablyPublished) {
      return Response.json({publication:null, status:'stale', evidence_state:'incomplete', acknowledgement:acknowledgementFor(audit),
        version:{id:version.id,revision:version.updated_date,published_fingerprint:version.published_fingerprint}});
    }
    return Response.json({
      publication: cleanPublicationForResponse(restorePublicationBassGraphEvidence(publication, cacheRecord)),
      status: 'published',
      version: {
        id: version.id,
        version_name: version.version_name || null,
        published_fingerprint: version.published_fingerprint || null,
          revision: version.updated_date ?? null,
        published_at: version.published_at || null,
        published_engine_version: version.published_engine_version || null,
        published_rp22_version: version.published_rp22_version || null,
        published_algorithm_version: version.published_algorithm_version || null,
        publication_reason: version.publication_reason || null,
      },
      acknowledgement: acknowledgementFor(audit),
    });
  } catch (error) {
    return unavailable(error?.response?.status ?? error?.status,500);
  }
}
