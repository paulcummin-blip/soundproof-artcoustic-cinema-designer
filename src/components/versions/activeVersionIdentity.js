// activeVersionIdentity.js
// ---------------------------------------------------------------------------
// One pure statement of which design version the designer is looking at, so the
// version name, the Current / Viewing-saved badge and the card's loading state
// are derived together and cannot disagree.
//
//  - The version being edited is the loaded design's version. Its record comes
//    from the project's version list, or, if the list does not contain it, from
//    the same shared single-flight read the design loader already made.
//  - "loading" is true only while that resolution is genuinely in flight.
//  - "unavailable" means resolution finished and no record exists. It is stated
//    as such, never shown as an endless "Loading…".
//  - "Current" is claimed only when the project's active pointer is known. An
//    unknown pointer states nothing rather than "Viewing saved version".
//
// Display only. It reads no entity and changes no version authority.
// ---------------------------------------------------------------------------

import { isSameVersion } from "./versionSwitchSafety.js";

export const VERSION_IDENTITY = Object.freeze({
  RESOLVED: "resolved",
  LOADING: "loading",
  UNAVAILABLE: "unavailable",
});

export function resolveActiveVersionIdentity({
  loadedVersionId = null,
  versions = [],
  activeVersionId = null,
  activeVersion = null,
  listLoading = false,
  listError = null,
  fallbackRecord = null,
  fallbackPending = false,
} = {}) {
  const list = Array.isArray(versions) ? versions : [];
  const record = loadedVersionId
    ? list.find((v) => isSameVersion(v?.id, loadedVersionId))
      || (fallbackRecord && isSameVersion(fallbackRecord.id, loadedVersionId) ? fallbackRecord : null)
    : activeVersion;

  const isCurrent = loadedVersionId
    ? (activeVersionId ? isSameVersion(loadedVersionId, activeVersionId) : null)
    : (record ? true : null);

  if (record) {
    return { state: VERSION_IDENTITY.RESOLVED, record, name: String(record.version_name || "").trim(), isCurrent };
  }
  const inFlight = listLoading || (!!loadedVersionId && fallbackPending);
  return {
    state: inFlight ? VERSION_IDENTITY.LOADING : VERSION_IDENTITY.UNAVAILABLE,
    record: null,
    name: "",
    isCurrent,
    error: inFlight ? null : (listError || null),
  };
}