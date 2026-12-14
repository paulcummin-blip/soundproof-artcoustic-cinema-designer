import { narrativeIsCurrent } from './reportNarrativeCurrent.js';
import { boundedExportRead } from '../../library/issuedDocument/issuedExportDurability.js';

// The writer can commit even when the gateway returns a timeout. Re-read the
// original accepted generation once. Never issue a second write on a timer.
export async function reconcileIntentTimeout({error,read,projectId,versionId,generation,forced,timeoutMs=8000}) {
  const status = Number(error?.response?.status ?? error?.status);
  if (status !== 504 && !/\b504\b/.test(error?.message || '')) return null;
  const saved = await boundedExportRead(read, 'Saved project summary', timeoutMs).catch(() => null);
  const engineering = saved?.source_fingerprints?.engineeringFingerprint;
  if (!forced && projectId && versionId && generation && engineering &&
      saved.payload?.design_intent?.evidence_fingerprints?.engineeringFingerprint === engineering &&
      saved.project_id === projectId && saved.version_id === versionId &&
      (saved.generated_at || saved.id) === generation && narrativeIsCurrent(saved)) return {verified:true};
  return {verified:false, reason:'The project summary request timed out (504). No PDF capture started. Retry to check the saved summary before continuing.'};
}
