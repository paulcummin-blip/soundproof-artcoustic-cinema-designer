import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { upstreamFailure } from '../../shared/sharePilotDiagnostics.js';
import { assertCapability, resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { readSharePilotConfiguration } from '../../shared/pilotShareFlag.js';
import { parseEditingFlag } from '../../shared/sharedEngineeringPublication.js';
import { performSharedEngineeringOperation } from '../../shared/sharedEngineeringPersistence.js';
import { createEngineeringIncidentReporter } from '../../shared/systemHealth/engineeringIncidentReporter.js';
import { waitUntil } from 'base44:runtime';

/**
 * sharedEngineeringPersistence
 * Authorised engineering cache reads/writes (Stage 1/2 placement caches, completed
 * bass authority cache, optimiser run history). The owning dealer reaches the
 * placement caches (service-only entities) after the server verifies ownership
 * through the stored Project/ProjectVersion; collaborators on a shared project
 * reach every entity under the project-level grant. Controlled-save writes need
 * current editing control. All authority lives in shared/sharedEngineeringPersistence.js.
 */
export default async function(req) {
  let verifiedRead = false;
  try {
    const base44 = createClientFromRequest(req);
    const sessionUser = await base44.auth.me();
    if (!sessionUser) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

    const access = await resolveAccountAccess(base44, sessionUser);
    try {
      assertCapability(access, 'soundProof');
    } catch {
      return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    let body = {};
    try {
      body = await req.json();
      verifiedRead = body?.op === 'filter' || body?.op === 'read_evidence';
    } catch {
      return Response.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }

    const service = base44.asServiceRole;
    // ADI-STORAGE-01: private evidence storage. Files are uploaded privately and read
    // back through a short-lived signed URL that never leaves this function.
    const storage = {
      put: async (bytes, name) => {
        const file = new File([bytes], name, { type: 'application/octet-stream' });
        const uploaded = await service.integrations.Core.UploadPrivateFile({ file });
        return uploaded?.file_uri;
      },
      get: async (fileUri) => {
        const { signed_url } = await service.integrations.Core.CreateFileSignedUrl({ file_uri: fileUri, expires_in: 60 });
        const res = await fetch(signed_url, { signal: AbortSignal.timeout(45000) });
        if (!res.ok) throw new Error('EVIDENCE_FETCH_FAILED');
        return new Uint8Array(await res.arrayBuffer());
      },
    };
    const sharePilot = await readSharePilotConfiguration(service.entities);
    const result = await performSharedEngineeringOperation(service.entities, {
      session: sessionUser,
      body,
      storage,
      onIncident: createEngineeringIncidentReporter(base44, { defer: (promise) => waitUntil(promise) }),
      sharedEditingEnabled: parseEditingFlag(Deno.env.get('SOUND_PROOF_SHARED_EDITING_ENABLED')),
      sharePilotEnabled: sharePilot.status === 'enabled',
      sharePilotUnavailable: sharePilot.status === 'unavailable',
      sharePilotFailure: sharePilot.upstream,
      ownerAccountId: String(access?.user?.account_id || '').trim(),
      isMasterAdmin: access?.isMasterAdmin === true,
    });
    if (result.status === 503) console.warn(JSON.stringify({event:'engineering_read_unavailable',
      stage:sharePilot.status === 'unavailable' ? 'configuration' : 'prerequisite_or_evidence',
      status:result.body.upstream_status, retry_after:result.body.retry_after}));
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    const upstream = upstreamFailure(error);
    console.warn(JSON.stringify({event:'shared_engineering_unavailable', ...upstream}));
    const temporary = upstream.upstream_status === 429 || upstream.upstream_status >= 500;
    return Response.json({ error: 'SHARED_ENGINEERING_PERSISTENCE_FAILED', rate_limited: upstream.upstream_status === 429,
      ...(verifiedRead && upstream.upstream_status === 429 ? { rate_limit_scope:'project_share_reads' } : {}),
      retry_after: upstream.retry_after }, { status: temporary ? 503 : 500 });
  }
}