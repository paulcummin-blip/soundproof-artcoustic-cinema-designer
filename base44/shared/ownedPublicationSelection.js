import { publicationMutation } from './publicationMutation.js';
// Selection runs after owner authorisation or the existing shared admission.
// Controlled saves retain their exact revision, account and editing fence.
import { hasSelectedBassEvidence, matchesSelectionInputs, resolvesSelection } from './publicationSelectionIdentity.js';
import { findPublication, retainPublications, PUBLICATION_RETENTION_RECENT } from './publishedEngineeringRead.js';
import { verifyCompatibilityReadback } from './engineeringPublicationCompatibility.js';
import { auditEngineeringPublication } from './publicationGateAuthority.js';

// An old version restored by key need not be the most recently written one.
// Reserve one of the existing history slots for its current entry during staging.
export function retainForSelection(publications, key, previous) {
  if (!previous || previous === key || !Object.hasOwn(publications, previous)) {
    return retainPublications({engineering_publications:publications}, key);
  }
  const { [previous]: protectedEntry, ...rest } = publications;
  const retained = retainPublications({engineering_publications:rest}, key, PUBLICATION_RETENTION_RECENT-1);
  return {publications:{...retained.publications,[previous]:protectedEntry},pruned:retained.pruned};
}

function conflict(stage) {
  return Object.assign(new Error('The saved evidence or design changed before selection. Verify the current design.'),
    {publicationConflict:true,publicationStage:stage});
}

// One conditional mutation, never a blind retry. A lost response can only
// succeed if the exact stored result is established by an independent read.
async function commit(entity, scope, patch, matches, stage, recoveries, previous) {
  if (!scope.id || !scope.updated_date) throw conflict(stage+'_revision');
  let count, writeError;
  try {
    const mutation = publicationMutation(previous, patch);
    if(scope.project_id==='6b1eb109ee22fee2ab5b8d32')console.info('DB13 '+stage+' '+new TextEncoder().encode(JSON.stringify({query:scope,data:mutation})).length+' '+Object.keys(patch).join(','));
    const result = await entity.updateMany(scope, mutation);
    count = result?.updated;
  } catch (error) {
    writeError = error;
  }
  if (count !== undefined && count !== 1) throw conflict(stage+'_revision');
  let row;
  try {
    row = await entity.get(scope.id);
  } catch (error) {
    throw Object.assign(new Error('Unable to verify stored engineering.'),{publicationStage:stage+'_read',cause:error});
  }
  if (matches(row)) {
    if (writeError) {
      recoveries.push({stage, status:Number(writeError?.response?.status ?? writeError?.status)||null});
      console.warn('[publishEngineering] lost write reply verified',recoveries.at(-1));
    }
    return row;
  }
  if (writeError) {
    throw Object.assign(new Error('Unable to store the verified engineering result.'), {publicationStage:stage+'_write',cause:writeError});
  }
  throw conflict(stage+'_unverified');
}

export async function selectVerifiedPublication({entities, project, version, cache, patch, publication, versionPatch}) {
  const recoveries = [];
  const controlled = version.controlled_save === true;
  const key = publication.engineering_fingerprint;
  const versionId=version.id, projectId=project.id;
  const sameScope = row => row?.project_id===projectId && (!row.account_id || row.account_id===project.account_id);
  if (!sameScope(version) || !sameScope(cache) ||
      cache.version_id!==versionId || !version.updated_date || !versionId || !projectId) throw conflict('scope');
  if (!hasSelectedBassEvidence(cache,publication)) throw conflict('bass_evidence');
  if (!matchesSelectionInputs(project,version,publication)) throw conflict('saved_inputs');
  // Keep an incomplete publication out of the history as well as off the version.
  if (!auditEngineeringPublication(publication,{expectedFingerprint:key,project,
    bassAuthorityAvailable:Object.keys(cache.completed_by_fingerprint || {}).length>0}).durablyPublished)
    throw conflict('incoming_evidence');
  const prior=version.published_fingerprint;
  const protectPrior=!!findPublication(cache,prior);
  const hasEvidence = row => {
    if (!sameScope(row) || row.id!==cache.id || row.version_id!==versionId ||
        (protectPrior && !findPublication(row,prior)) ||
        (row.current_fingerprint && row.current_fingerprint!==publication.provenance?.bass_fingerprint)) return false;
    const stored = findPublication(row,key);
    return !!stored && hasSelectedBassEvidence(row,stored) && stored.published_at===publication.published_at &&
      stored.engine_version===publication.engine_version && stored.rp22_version===publication.rp22_version &&
      stored.algorithm_version===publication.algorithm_version &&
      JSON.stringify(stored.engineering_summary)===JSON.stringify(publication.engineering_summary) &&
      stored?.provenance?.bass_fingerprint===publication.provenance?.bass_fingerprint &&
      JSON.stringify(stored.parameter_index)===JSON.stringify(publication.parameter_index) &&
      JSON.stringify(stored.bass_evidence)===JSON.stringify(publication.bass_evidence) &&
      verifyCompatibilityReadback(publication,stored) &&
      auditEngineeringPublication(stored,{expectedFingerprint:key, project,
        bassAuthorityAvailable:Object.keys(row.completed_by_fingerprint || {}).length>0}).durablyPublished===true;
  };
  let storedCache = cache;
  if (Object.keys(patch).length) {
    storedCache = await commit(entities.ProjectAnalysisCache, {
      id:cache.id, project_id:projectId, version_id:versionId, updated_date:cache.updated_date,
    },patch,hasEvidence,'evidence',recoveries,cache.engineering_publications);
  } else if (!hasEvidence(cache)) {
    throw conflict('existing_evidence');
  }
  const selected = row => sameScope(row) && row.id===versionId && (row.controlled_save===true)===controlled &&
    Object.entries(versionPatch).every(([field,value])=>row[field]===value);
  // No timestamp churn or second version mutation after a lost acknowledgement.
  const storedVersion = selected(version) ? await entities.ProjectVersion.get(versionId) :
    await commit(entities.ProjectVersion, {
      id:versionId, project_id:projectId, updated_date:version.updated_date,
      ...(controlled ? {controlled_save:true} : {}),
      ...(version.account_id ? {account_id:version.account_id} : {}),
    },versionPatch,selected,'selection',recoveries);
  // Recheck after the pointer CAS. A background target update can legitimately
  // move the cache revision. In that case verify the actual entry again.
  let latest;
  try {
    [latest]=await entities.ProjectAnalysisCache.filter(
      {project_id:projectId,version_id:versionId},'-updated_date',1,0,['id','updated_date','current_fingerprint']);
  } catch (cause) {
    throw Object.assign(new Error('Unable to confirm selected evidence.'),{publicationStage:'selected_evidence_read',cause});
  }
  if (latest?.id!==cache.id) throw conflict('cache_selection');
  if (latest.updated_date!==storedCache.updated_date || latest.current_fingerprint!==storedCache.current_fingerprint) {
    storedCache=await entities.ProjectAnalysisCache.get(cache.id);
    if (!hasEvidence(storedCache)) throw conflict('changed_evidence');
  }
  if (!selected(storedVersion) || (selected(version) && version.updated_date!==storedVersion.updated_date) ||
      !resolvesSelection(project,storedVersion,storedCache,findPublication(storedCache,key))) throw conflict('selection_unverified');
  return {storedCache,storedVersion,recoveries};
}
