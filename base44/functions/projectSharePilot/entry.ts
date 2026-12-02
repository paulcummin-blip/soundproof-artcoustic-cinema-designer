import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { handlePilot, parseSharedEditingFlag, SHARED_EDITING_ENV } from './handler.js';
import { readSharePilotEnabled } from '../../shared/pilotShareFlag.js';

export default async function (request: Request) {
  const client = createClientFromRequest(request);
  const entities = client.asServiceRole.entities;
  // Read the master switch from the protected SystemConfig singleton on every
  // request. Missing/false/unreadable resolves to disabled (fail closed). This
  // replaces the SOUND_PROOF_SHARE_PILOT_ENABLED environment variable.
  const enabled = await readSharePilotEnabled(entities);
  // Collaborative editing is a separate server-side switch. Missing, empty or
  // anything other than "true" resolves to disabled (fail closed).
  let sharedEditingEnabled = false;
  try {
    sharedEditingEnabled = parseSharedEditingFlag(Deno.env.get(SHARED_EDITING_ENV));
  } catch {
    sharedEditingEnabled = false;
  }
  return handlePilot(request, {
    enabled,
    sharedEditingEnabled,
    authenticate: () => client.auth.me(),
    service: () => entities,
  });
}