// Establishes the real outcome of an admitted-but-unsettled save by reading the
// persisted records. A client request, a timeout or an exception is never
// evidence. Returns:
//   'landed'     every planned write is verifiably present (stamped save id for
//                the version write, matching fields for a project write)
//   'uncertain'  anything else. Untouched records do NOT prove the write failed:
//                Base44 publishes no maximum write lifetime, so an in-flight
//                request may still commit later. Elapsed time is never evidence.
//                Editing stays blocked until a landed write is established from
//                the persisted records (or an admin reconciles).

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function establishOutcome(pending, { readVersion, readProject, now = Date.now }) {
  const writes = pending?.plan?.writes;
  if (!pending || !Array.isArray(writes) || writes.length === 0) return 'uncertain';

  const states = [];
  for (const write of writes) {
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