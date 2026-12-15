import { PERSISTENCE_OUTCOME as OUTCOME, classifyPersistenceWrite, persistenceError, verificationError } from './persistenceOutcome.js';
import { buildPersistedBassAuthority, isAuthoritativeBassContract } from './completedBassResultPersistence';

const fields = ['id', 'project_id', 'version_id', 'account_id', 'status', 'current_fingerprint',
  'completed_cache_version', 'instance_authority_version', 'metric_schema_version', 'completed_by_fingerprint'];
export function canonicalSavedValue(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalSavedValue).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort()
    .filter(key => value[key] !== undefined).map(key => JSON.stringify(key) + ':' + canonicalSavedValue(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
const same = (a, b) => canonicalSavedValue(a) === canonicalSavedValue(b);

/**
 * A write acknowledgement that returns the exact stored record with every intended field
 * is persistence. Anything less (a lost, failed or partial response) is verified by a
 * fresh read before it is accepted.
 */
export async function persistBassAuthorityDurably(entity, payload, { accountId = null, recommendation = null, takeRecommendation = null } = {}) {
  const query = { project_id: payload.project_id, version_id: payload.version_id };
  if (!query.project_id || !query.version_id || query.project_id === 'free' || query.version_id === 'free')
    throw persistenceError(OUTCOME.ADMISSION_DENIED, 'A saved project and version are required.');
  const fp = payload.current_fingerprint;
  const desired = payload.completed_by_fingerprint?.[fp];
  if (payload.status === 'complete' && (!desired || desired.job?.resultFingerprint !== fp || !isAuthoritativeBassContract(desired)))
    throw persistenceError(OUTCOME.ADMISSION_DENIED, 'The completed bass contract does not match its authority fingerprint.');
  const read = async () => {
    const columns = payload.target_cache ? [...fields, 'target_cache'] : fields;
    const rows = await entity.filter(query, '-updated_date', 100, 0, columns);
    if (!Array.isArray(rows)) throw new Error('Bass persistence read returned an invalid response.');
    if (rows.length === 100) throw new Error('Bass persistence found too many cache records to reconcile safely.');
    return rows;
  };
  let before;
  try { before = await read(); }
  catch (error) { throw verificationError('Existing bass evidence could not be verified.', error); }
  // Reuse the freshest durable row, not a captured null/old row from before a queued write.
  const target = before[0] || null;
  // Seal before constructing the intended payload, including for no-op reads.
  // A later attachment must take the independent locked verification path.
  if (takeRecommendation) recommendation = takeRecommendation();
  const completed = Object.assign({}, payload.completed_by_fingerprint || {},
    ...before.slice().reverse().map(row => row.completed_by_fingerprint || {}));
  // An explicitly attached recommendation supersedes ONLY this exact
  // snapshot's previous recommendation. All other writes retain it as usual.
  if (recommendation && desired && completed[fp]?.recommendation) {
    completed[fp] = { ...completed[fp], recommendation: undefined };
  }
  const bounded = buildPersistedBassAuthority({
    version: payload.completed_cache_version, instanceAuthorityVersion: payload.instance_authority_version,
    metricSchemaVersion: payload.metric_schema_version, currentFingerprint: fp, completedByFingerprint: completed,
  }, fp, recommendation && desired ? { ...desired, recommendation } : desired || null);
  const write = { ...payload, completed_by_fingerprint: bounded.completedByFingerprint };
  if (!target?.account_id && accountId) write.account_id = accountId;
  const matches = row => row?.project_id === query.project_id && row?.version_id === query.version_id
    && Object.entries(write).every(([key, value]) => same(row[key], value));
  // A fresh read is a valid no-op receipt; a session signature or old object is not.
  const currentClaims = before.filter(row => row.status === 'complete' && row.current_fingerprint === fp);
  if (currentClaims.some(row => desired && !same(row.completed_by_fingerprint?.[fp], desired) && row.id !== target?.id))
    throw verificationError('Conflicting completed bass records exist for the same fingerprint.');
  if (target && matches(target)) return { row: target, disposition: 'verified-existing', fingerprint: fp };
  // Status-only transitions must not upload the last finished curves again.
  // Still verify the entire intended record, including each omitted field.
  const changes = { ...write };
  if (target?.id) for (const field of ['completed_by_fingerprint','target_cache']) {
    if (Object.hasOwn(write,field) && same(target[field],write[field])) delete changes[field];
  }
  let writeError = null;
  let response = null;
  try {
    response = target?.id ? await entity.update(target.id, changes) : await entity.create(write);
    if (response?.error || response?.success === false) writeError = persistenceError(
      OUTCOME.FAILED, response?.message || response?.error || 'Bass save was unsuccessful.',
    );
  } catch (error) { writeError = error; }
  // STEP-4: a successful write whose own acknowledgement is the targeted stored record
  // carrying every intended field has established the complete outcome; no second read.
  // A rejected, failed, partial or different response is NOT acknowledged and is reconciled.
  if (!writeError && response?.id && (!target?.id || response.id === target.id) && matches(response)) {
    return { row: response, disposition: 'verified-acknowledgement', fingerprint: fp };
  }
  // Also reconcile a committed write whose HTTP acknowledgement was lost. Never create again here.
  let after;
  try { after = await read(); }
  catch (error) {
    const kind = writeError ? classifyPersistenceWrite(writeError) : OUTCOME.OUTCOME_UNVERIFIED;
    throw persistenceError(kind, kind === OUTCOME.OUTCOME_UNVERIFIED
      ? 'Bass save outcome is unverified. Retry Save will reconcile storage before writing: ' + error.message
      : writeError.message, kind === OUTCOME.OUTCOME_UNVERIFIED ? error : writeError);
  }
  const id = target?.id || response?.id;
  const verified = after.find(row => (!id || row.id === id) && matches(row));
  const conflicting = after.some(row => row.id !== verified?.id && row.status === 'complete'
    && row.current_fingerprint === fp && !same(row.completed_by_fingerprint?.[fp], verified?.completed_by_fingerprint?.[fp]));
  if (!verified || conflicting) {
    const kind = conflicting ? OUTCOME.OUTCOME_UNVERIFIED
      : writeError ? classifyPersistenceWrite(writeError) : OUTCOME.FAILED;
    throw persistenceError(kind, conflicting
      ? 'Conflicting completed bass records exist for the same fingerprint. No current authority was accepted.'
      : 'Bass save could not be verified by durable readback' + (writeError ? ': ' + writeError.message : '.'), writeError);
  }
  return { row: verified, disposition: writeError ? 'reconciled-after-uncertain-write' : 'verified-readback', fingerprint: fp };
}