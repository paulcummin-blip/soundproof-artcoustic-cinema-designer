import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { assertCapability, resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { readSharePilotEnabled } from '../../shared/pilotShareFlag.js';
import { parseEditingFlag } from '../../shared/sharedEngineeringPublication.js';
import { performSharedEngineeringOperation } from '../../shared/sharedEngineeringPersistence.js';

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
    } catch {
      return Response.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }

    const service = base44.asServiceRole;
    const result = await performSharedEngineeringOperation(service.entities, {
      session: sessionUser,
      body,
      sharedEditingEnabled: parseEditingFlag(Deno.env.get('SOUND_PROOF_SHARED_EDITING_ENABLED')),
      sharePilotEnabled: await readSharePilotEnabled(service.entities),
      ownerAccountId: String(access?.user?.account_id || '').trim(),
      isMasterAdmin: access?.isMasterAdmin === true,
    });
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    return Response.json({ error: 'SHARED_ENGINEERING_PERSISTENCE_FAILED', message: error?.message || 'Unable to complete the engineering operation.' }, { status: 500 });
  }
}