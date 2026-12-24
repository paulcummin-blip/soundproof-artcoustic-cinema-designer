/**
 * GUARDIAN-02 — the only database access the monitor has.
 *
 * The monitor receives this object and never the SDK client, so its authority is
 * exactly the methods below. Incidents, occurrences, operations and the pause
 * control are read. The only writes are a new assessment and the monitor's own
 * state record. There is no method that could write anything else.
 */

const list = (page) => (Array.isArray(page) ? page : page?.items || []);
const CHUNK = 100;

async function byIds(table, field, ids) {
  const unique = [...new Set((ids || []).filter(Boolean))];
  const rows = [];
  for (let i = 0; i < unique.length; i += CHUNK) {
    const part = unique.slice(i, i + CHUNK);
    rows.push(...list(await table.filter({ [field]: { $in: part } }, '-created_date', CHUNK * 5)));
  }
  return rows;
}

export function createMonitorStore(base44) {
  const E = base44.asServiceRole.entities;
  const afterCursor = (state, untilIso) => ({
    timestamp: { $gte: state.cursor_at, $lte: untilIso },
    ...(state.cursor_ids?.length ? { id: { $nin: state.cursor_ids } } : {}),
  });
  const readState = async () => list(await E.GuardianMonitorState.filter({ record_key: 'guardian_monitor' }, 'created_date', 1))[0] || null;

  return Object.freeze({
    readControl: async () => list(await E.GuardianControl.filter({ record_key: 'guardian' }, '-created_date', 1))[0] || null,
    listOccurrencesAfter: async (state, untilIso, limit) => list(await E.IncidentOccurrence.filter(afterCursor(state, untilIso), 'timestamp', limit)),
    readOccurrences: (ids) => byIds(E.IncidentOccurrence, 'id', ids),
    listRelatedOccurrences: async (occ, sinceIso, limit) => list(await E.IncidentOccurrence.filter(
      { operation: occ.operation, error_code: occ.error_code, runtime_environment: occ.runtime_environment, timestamp: { $gte: sinceIso } }, '-timestamp', limit)),
    readIncidents: (ids) => byIds(E.SystemHealthIncident, 'id', ids),
    listCompletedOperations: async (projectId, types, afterIso) => list(await E.MonitoredOperation.filter(
      { project_id: projectId, operation_type: { $in: types }, state: 'completed', started_at: { $gt: afterIso } }, '-started_at', 5)),
    listAssessmentsFor: (ids) => byIds(E.GuardianAssessment, 'occurrence_id', ids),
    listAssessmentsSince: async (sinceIso, limit) => list(await E.GuardianAssessment.filter({ requested_at: { $gte: sinceIso } }, '-requested_at', limit)),
    readState,

    // Guardian's own records. Nothing else is writable.
    createAssessment: (data) => E.GuardianAssessment.create(data),
    async createState(data) {
      await E.GuardianMonitorState.create(data);
      // Two first runs at once both read back the same, oldest record.
      return readState();
    },
    updateState: (id, patch) => E.GuardianMonitorState.updateMany({ id }, { $set: patch }),
    /** One run at a time. Succeeds only when no run holds an unexpired lease. */
    async claimRun(id, nowIso, patch) {
      const result = await E.GuardianMonitorState.updateMany(
        { id, $or: [{ lease_expires_at: null }, { lease_expires_at: { $lte: nowIso } }] }, { $set: patch });
      return result?.updated === 1;
    },
    /** Written only by the run that still holds the lease. */
    async finishRun(id, token, patch) {
      const result = await E.GuardianMonitorState.updateMany({ id, run_token: token }, { $set: patch });
      return result?.updated === 1;
    },
  });
}

/** The same reads with every write kept in memory, so monitoring can be shown on
 *  real evidence without recording anything. */
export function createPreviewStore(store) {
  let state = null;
  const assessments = [];
  return Object.freeze({
    ...store,
    assessments,
    readState: async () => state,
    createState: async (data) => { state = { id: 'preview', ...data }; return state; },
    updateState: async (_id, patch) => { state = { ...state, ...patch }; },
    claimRun: async (_id, _now, patch) => { state = { ...state, ...patch }; return true; },
    finishRun: async (_id, _token, patch) => { state = { ...state, ...patch }; return true; },
    createAssessment: async (data) => { assessments.push(data); return data; },
    listAssessmentsFor: async () => [],
    listAssessmentsSince: async () => assessments,
  });
}