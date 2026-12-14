// Standalone owner publication only. Shared saves keep their own admission,
// fencing, pending-operation recovery and settlement in publishEngineering.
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
async function commit(entity, scope, patch, matches, stage) {
  if (!scope.id || !scope.updated_date) throw conflict(stage+'_revision');
  let count, writeError;
  try {
    const result = await entity.updateMany(scope, {$set:patch});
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
  if (matches(row)) return row;
  if (writeError) {
    throw Object.assign(new Error('Unable to store the verified engineering result.'), {publicationStage:stage+'_write',cause:writeError});
  }
  throw conflict(stage+'_unverified');
}

export async function selectOwnedPublication({entities, project, version, cache, patch, publication, versionPatch}) {
  const key = publication.engineering_fingerprint;
  const versionId=version.id, projectId=project.id;
  const sameScope = row => row?.project_id===projectId && (!row.account_id || row.account_id===project.account_id);
  if (!sameScope(version) || version.controlled_save===true || !sameScope(cache) ||
      cache.version_id!==versionId || !version.updated_date || !versionId || !projectId) throw conflict('scope');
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
    return !!stored && stored.published_at===publication.published_at &&
      stored.engine_version===publication.engine_version && stored.rp22_version===publication.rp22_version &&
      stored.algorithm_version===publication.algorithm_version &&
      JSON.stringify(stored.engineering_summary)===JSON.stringify(publication.engineering_summary) &&
      stored?.provenance?.bass_fingerprint===publication.provenance?.bass_fingerprint &&
      verifyCompatibilityReadback(publication,stored) &&
      auditEngineeringPublication(stored,{expectedFingerprint:key, project,
        bassAuthorityAvailable:Object.keys(row.completed_by_fingerprint || {}).length>0}).durablyPublished===true;
  };
  let storedCache = cache;
  if (Object.keys(patch).length) {
    storedCache = await commit(entities.ProjectAnalysisCache, {
      id:cache.id, project_id:projectId, version_id:versionId, updated_date:cache.updated_date,
    },patch,hasEvidence,'evidence');
  } else if (!hasEvidence(cache)) {
    throw conflict('existing_evidence');
  }
  const storedVersion = await commit(entities.ProjectVersion, {
    id:versionId, project_id:projectId, updated_date:version.updated_date,
    ...(version.account_id ? {account_id:version.account_id} : {}),
  },versionPatch,row=>sameScope(row) && row.id===versionId && row.controlled_save!==true &&
    Object.entries(versionPatch).every(([field,value])=>row[field]===value), 'selection');
  return {storedCache,storedVersion};
}
