import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { handlePilot } from './handler.js';
import { readSharePilotEnabled } from '../../shared/pilotShareFlag.js';

export default async function (request: Request) {
  const client = createClientFromRequest(request);
  const entities = client.asServiceRole.entities;
  // Read the master switch from the protected SystemConfig singleton on every
  // request. Missing/false/unreadable resolves to disabled (fail closed). This
  // replaces the SOUND_PROOF_SHARE_PILOT_ENABLED environment variable.
  const enabled = await readSharePilotEnabled(entities);
  return handlePilot(request, {
    enabled,
    authenticate: () => client.auth.me(),
    service: () => entities,
  });
}