// Establishes the real outcome of an admitted-but-unsettled save by reading the
// persisted records. A client request, a timeout or an exception is never
// evidence. Returns:
//   'landed'     every planned write is verifiably present (stamped save id for
//                the version write, matching fields for a project write, pointer
//                AND stored publication for an engineering publication)
//   'uncertain'  anything else. Untouched records do NOT prove the write failed:
//                Base44 publishes no maximum write lifetime, so an in-flight
//                request may still commit later. Elapsed time is never evidence.
//                Editing stays blocked until a landed write is established from
//                the persisted records (or an admin reconciles).
//
// SHARE-02Q2: a write with entity 'EngineeringPublication' is landed only when the
// ProjectVersion pointer names the fingerprint AND the cache record holds that
// publication. A pointer without its publication (or the reverse) is uncertain.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

import { matchesPublicationIntent } from './engineeringPublicationCompatibility.js';
import { DOCUMENT_WRITE, ENGINEERING_WRITE, evaluateEngineeringWrite } from './engineeringWriteOutcome.mjs';

export async function establishOutcome(pending, { readVersion, readProject, readCache, readEngineeringRecords, now = Date.now }) {
  const writes = pending?.plan?.writes;
  if (!pending || !Array.isArray(writes) || writes.length === 0) return 'uncertain';

  const states = [];
  for (const write of writes) {
    // SHARE-02Q4A: an admitted engineering cache write is landed only when its
    // exact scoped fields (by digest) are verifiably present in the stored record.
    if (write.entity === ENGINEERING_WRITE || write.entity === DOCUMENT_WRITE) {
      states.push(await evaluateEngineeringWrite(write, { readEngineeringRecords, operationId: pending.id }));
      continue;
    }
    if (write.entity === 'EngineeringPublication') {
      const version = await readVersion(write.versionId);
      const cache = typeof readCache === 'function' ? await readCache(write.projectId, write.versionId) : null;
      if (!version) return 'uncertain';
      const pointer = version.published_fingerprint === write.fingerprint;
      const storedPublication = cache?.engineering_publications?.[write.fingerprint];
      const stored = !!storedPublication;
      // A plan carrying the intended publication identity is landed only when that
      // exact identity (both stamps + report snapshot) is stored: an unchanged key
      // can still hold the OLD publication. A plan without intent (legacy) keeps
      // the key-only criterion.
      const identityLanded = !write.intent || matchesPublicationIntent(write.intent, storedPublication);
      if (pointer && stored && identityLanded) states.push('landed');
      else if (!pointer && !stored && String(version.updated_date) === String(write.revision)) states.push('not_landed');
      else states.push('uncertain');
      continue;
    }
    const record = write.entity === 'ProjectVersion' ? await readVersion(write.id) : await readProject(write.id);
    if (!record) return 'uncertain';
    const untouched = String(record.updated_date) === String(write.revision);
    if (untouched) { states.push('not_landed'); continue; }
    if (write.entity === 'ProjectVersion') {
      states.push(record.design_state?._sharedSaveId === pending.id ? 'landed' : 'uncertain');
    } else {
      const fields = Object.entries(write.patch || {});
      states.push(fields.length > 0 && fields.every(([k, v]) => same(record[k], v)) ? 'landed' : 'uncertain');
    }
  }

  if (states.every((s) => s === 'landed')) return 'landed';
  return 'uncertain';
}