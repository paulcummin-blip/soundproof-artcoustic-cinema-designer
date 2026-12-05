/**
 * pilotShareFlag.js (shared)
 * --------------------------
 * The SHARE-01 restricted project-sharing pilot master switch.
 *
 * The flag is a single boolean, `share_pilot_enabled`, on the SystemConfig
 * singleton. It defaults OFF, and OFF is the whole of the normal product: the
 * projectSharePilot handler returns PILOT_DISABLED before any participant,
 * account, project or version check runs.
 *
 * Resolution happens on the server, from the SystemConfig record, on every
 * pilot request, so a browser cannot enable the pilot for itself and a stale
 * environment variable can never leave it on. Unverifiable configuration
 * fails closed without reporting a confirmed switch-off.
 *
 * This switch is an ADDITIONAL gate only. It never replaces the pilot's
 * immutable participant, account, project, version, grant-generation or
 * service-role restrictions, which the handler enforces unchanged.
 *
 * Pure module: no React, no Deno runtime APIs.
 */

import { upstreamFailure } from './sharePilotDiagnostics.js';

/** The SystemConfig field the flag lives in. */
export const SHARE_PILOT_FLAG_FIELD = 'share_pilot_enabled';

/** Read the live singleton without reusing an earlier authorization decision. */
export async function readSharePilotConfiguration(serviceEntities) {
  try {
    const result = await serviceEntities.SystemConfig.filter({}, '-created_date', 2);
    const rows = Array.isArray(result) ? result : result?.items;
    if (!Array.isArray(rows)) return { status: 'unavailable', reason: 'config_response_invalid' };
    if (rows.length !== 1) return { status: 'unavailable', reason: 'config_singleton_unverified' };
    const enabled = rows[0]?.[SHARE_PILOT_FLAG_FIELD];
    if (typeof enabled !== 'boolean') return { status: 'unavailable', reason: 'config_value_unverified' };
    return { status: enabled ? 'enabled' : 'disabled' };
  } catch (error) {
    const upstream = upstreamFailure(error);
    return {
      status: 'unavailable', reason: 'config_read_failed',
      ...(Object.keys(upstream).length ? { upstream } : {}),
    };
  }
}

// Other consumers need only a strict fail-closed authorization predicate.
export async function readSharePilotEnabled(serviceEntities) {
  return (await readSharePilotConfiguration(serviceEntities)).status === 'enabled';
}

/**
 * The flag configuration as it is written back by a master admin.
 *
 * @param {Object} input
 * @param {boolean} [input.enabled]
 * @param {string} [input.updatedBy]
 * @param {string} [input.updatedAt]
 */
export function sharePilotFlagPayload({ enabled = false, updatedBy = null, updatedAt = null } = {}) {
  return {
    [SHARE_PILOT_FLAG_FIELD]: enabled === true,
    share_pilot_updated_at: updatedAt,
    share_pilot_updated_by: updatedBy,
  };
}