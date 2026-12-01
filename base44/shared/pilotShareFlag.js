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
 * environment variable can never leave it on. The read fails closed: a missing
 * record, a missing field, a non-true value, or any retrieval error all resolve
 * to disabled.
 *
 * This switch is an ADDITIONAL gate only. It never replaces the pilot's
 * immutable participant, account, project, version, grant-generation or
 * service-role restrictions, which the handler enforces unchanged.
 *
 * Pure module: no React, no Deno runtime APIs.
 */

/** The SystemConfig field the flag lives in. */
export const SHARE_PILOT_FLAG_FIELD = 'share_pilot_enabled';

/**
 * Read the pilot master switch from the SystemConfig singleton, server-side.
 *
 * Returns true ONLY when the singleton record exists AND its
 * `share_pilot_enabled` field is strictly true. Returns false for a missing
 * record, a missing/false field, or any retrieval error — fail closed.
 *
 * @param {Object} serviceEntities — base44.asServiceRole.entities (must expose SystemConfig)
 * @returns {Promise<boolean>}
 */
export async function readSharePilotEnabled(serviceEntities) {
  try {
    const result = await serviceEntities.SystemConfig.filter({}, { limit: 1 });
    const record = (Array.isArray(result) ? result : (result?.items || []))[0] || null;
    return record?.[SHARE_PILOT_FLAG_FIELD] === true;
  } catch {
    return false; // fail closed: configuration cannot be retrieved
  }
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