import { currentEngineeringPublication } from './currentEngineeringPublication.js';

const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const transient = status => [500,502,503,504,408].includes(status);

// The normal transport already records the first HTTP failure in System Health.
// Reconcile only the current version pointer, never a historical key. A second
// call reuses the exact request and revision, with no recursive retry.
export async function deliverPublication({request,invoke,readCurrent,canContinue,standalone}) {
  try {
    return await invoke(request);
  } catch (error) {
    const status=Number(error?.response?.status || error?.status || 0);
    const body=error?.response?.data;
    const upstream=Number(body?.upstream_status || 0);
    // A conditional selection can report a revision conflict even when the
    // requested publication is already selected. Reconcile once, never retry
    // a conflicted mutation. A genuine edit must win.
    const selectionConflict=status===409 && body?.error==='PUBLICATION_UNVERIFIED'
      && body?.stage==='selection_revision';
    if (!standalone || !canContinue() || !request.expected_version_revision ||
        !(selectionConflict || transient(status) || (!status && ['ERR_NETWORK','ECONNABORTED','ETIMEDOUT'].includes(error?.code))) ||
        (upstream && !transient(upstream))) throw error;
    const current=await readCurrent();
    if (!canContinue() || current?.readState!=='success' || current?.version?.id!==request.version_id) throw error;
    const receipt={firstStatus:status || null,stage:body?.stage || 'transport'};
    const match=currentEngineeringPublication(current,{
      projectId:request.project_id,versionId:request.version_id,
      engineeringFingerprint:request.engineering_fingerprint,
      bassFingerprint:request.provenance.bass_fingerprint,
    });
    if (canContinue() && match && match.published_at && match.published_at===current.version.published_at &&
        match.provenance?.engineering_inputs_fingerprint===request.provenance.engineering_inputs_fingerprint &&
        match.provenance?.report_facts_fingerprint===request.provenance.report_facts_fingerprint &&
        same(match.engineering_summary,request.engineering_summary) &&
        same(match.report_snapshot,request.report_snapshot)) {
      return {data:current,recovery:{...receipt,action:'verified_by_read'}};
    }
    // A changed revision, an unresolved same-key record, or a failed fresh
    // read is not authority to try another write. The server rechecks both
    // row revisions and reuses any already-stored candidate under its key.
    if (selectionConflict || !canContinue() || current.version.revision!==request.expected_version_revision ||
        current.version.published_fingerprint===request.engineering_fingerprint ||
        !['published','stale','not_calculated'].includes(current.status) ||
        (current.status==='published' && (!current.acknowledgement?.durably_published ||
          current.version.published_fingerprint!==current.publication?.engineering_fingerprint))) throw error;
    const response=await invoke(request);
    return {...response,recovery:{...receipt,action:'conditional_retry'}};
  }
}
