import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import {
  SHARE_PILOT_FLAG_FIELD,
  sharePilotFlagPayload,
} from '../../shared/pilotShareFlag.js';

/**
 * Read and set the SHARE-01 restricted project-sharing pilot master switch —
 * master admins only.
 *
 * The flag lives as the `share_pilot_enabled` boolean on the singleton
 * SystemConfig record and defaults OFF. A master admin may switch it on or off;
 * a dealer, client or account admin can neither read nor change it. The pilot
 * handler resolves the flag itself from the same record on every request rather
 * than trusting anything a caller sends, so this function only changes the
 * stored value — it grants no pilot access by itself.
 *
 * Setting the flag to false takes effect immediately on the next pilot request
 * without republication, because the handler reads the live record every time.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const accessContext = await resolveAccountAccess(base44, user);
    if (accessContext?.isMasterAdmin !== true) {
      return Response.json(
        { error: 'Master admin access is required to change the SHARE-01 pilot flag.' },
        { status: 403 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const { action, enabled } = body || {};

    const service = base44.asServiceRole;
    const configResult = await service.entities.SystemConfig.filter({}, { limit: 1 });
    const configRecord = (Array.isArray(configResult) ? configResult : (configResult?.items || []))[0] || null;

    if (action === 'set') {
      const payload = sharePilotFlagPayload({
        enabled: enabled === true,
        updatedBy: user.full_name || user.email || 'Master admin',
        updatedAt: new Date().toISOString(),
      });

      if (configRecord?.id) {
        await service.entities.SystemConfig.update(configRecord.id, payload);
      } else {
        await service.entities.SystemConfig.create(payload);
      }

      return Response.json({
        ok: true,
        enabled: payload[SHARE_PILOT_FLAG_FIELD],
        updated_at: payload.share_pilot_updated_at,
        updated_by: payload.share_pilot_updated_by,
      });
    }

    return Response.json({
      ok: true,
      enabled: configRecord?.[SHARE_PILOT_FLAG_FIELD] === true,
      updated_at: configRecord?.share_pilot_updated_at || null,
      updated_by: configRecord?.share_pilot_updated_by || null,
    });
  } catch (error) {
    return Response.json(
      { error: error?.message || 'The SHARE-01 pilot flag could not be read.' },
      { status: 500 },
    );
  }
}