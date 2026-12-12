// roomPreviewEligibility.js
// ---------------------------------------------------------------------------
// When the live Room response (the lightweight normalized room-transfer worker)
// is allowed to run.
//
// The Room response is advisory and room-only. It depends ONLY on valid
// geometry: a resolved geometry fingerprint, at least one source and a
// reference listening position. It deliberately takes NO calculation-lifecycle
// input (no manual request, no calculation-in-progress flag): the authoritative
// assessment and the Room response are independent, so the designer keeps
// near-immediate feedback while the full assessment runs.
//
// Authority is untouched. `roomPreviewExclusive` only says the calculated layers
// must not be shown because no completed result matches the current design; the
// Calculated response and P14/P18/P19/P20 still come exclusively from the
// published, fingerprint-matched contract.
// ---------------------------------------------------------------------------

/**
 * Listener scope prepared before the graph asks for another one, so the default
 * (RSP) room response is already calculated when Bass Design opens.
 */
export const DEFAULT_ROOM_PREVIEW_SELECTION = Object.freeze({ mode: "rsp" });

/**
 * @param {object} p
 * @param {string|null} p.geometryFingerprint  live product-independent geometry identity
 * @param {number} p.sourceCount               number of valid subwoofer sources
 * @param {boolean} p.hasRsp                   a reference listening position exists
 * @param {boolean} p.completedContractMatches a published contract matches the current design
 * @returns {{ roomPreviewActive: boolean, roomPreviewExclusive: boolean }}
 */
export function resolveRoomPreviewState({
  geometryFingerprint = null,
  sourceCount = 0,
  hasRsp = false,
  completedContractMatches = false,
} = {}) {
  const roomPreviewActive = !!geometryFingerprint && Number(sourceCount) > 0 && !!hasRsp;
  return {
    roomPreviewActive,
    roomPreviewExclusive: roomPreviewActive && !completedContractMatches,
  };
}