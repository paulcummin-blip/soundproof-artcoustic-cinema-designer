// Live engineering must represent the selected saved version. Historical reports
// request their frozen key explicitly and do not follow today's selection.
import { hasRetainedBassEvidence, resolveBassEvidenceForPublication } from './bassEvidencePublication.js';
import { auditPublicationContract } from './engineeringPublicationContract.js';

const array = value => {
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return null; } }
  return Array.isArray(value) ? value : null;
};
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const position = p => [p?.x,p?.y,p?.z];
const sub = s => [s.id,s.model,s.enabled !== false,position(s.position),s.bottomHeightM ?? 0,
  s.rotationDeg ?? 0,s.orientation ?? 'vertical',s.delayMs ?? 0,s.gainDb ?? 0,
  s.polarity ?? 1,s.phaseControlDeg ?? 0];
const seat = s => [s.id,...position(s),s.rowNumber ?? 1,s.priority || 'secondary'];
const speaker = s => [s.id,s.role,s.model,position(s.position)];
function matchesList(saved, frozen, project) {
  if (saved == null) return true; // fields absent from older designs
  const a=array(saved), b=array(frozen);
  return !!a && !!b && a.length===b.length && a.every((x,i)=>x && b[i] && same(project(x),project(b[i])));
}

export function matchesSelectionInputs(project, version, publication) {
  const r=publication?.report_snapshot?.report_project;
  if (!r || r.project_id!==project.id || r.version_id!==version.id ||
      r.version_name!==version.version_name || version.project_id!==project.id) return false;
  for (const k of ['room_width','room_length','room_height']) {
    if (project[k]!=null && !(Math.abs(Number(project[k])-Number(r[k]))<1e-7)) return false;
  }
  const d=version.design_state;
  if (!d) return false;
  for (const k of ['screen_size','screen_front_plane_m','dolby_config','acoustic_treatment_enabled','selected_abfuser_qty']) {
    if (d[k]!=null && d[k]!==r[k]) return false;
  }
  return matchesList(d.seating_positions,r.seating_positions,seat) &&
    matchesList(d.selected_speakers,r.selected_speakers,speaker) &&
    matchesList(d.subwooferInstances,r.subwooferInstances,sub) &&
    (!d.spl_config?.crossover || same(d.spl_config.crossover,r.spl_config?.crossover));
}

// Completed contracts can be evicted after the verified graph has been
// frozen. Legacy publications may instead rely on the same completed result.
// A summary or the presence of some other completed contract is insufficient.
export function hasSelectedBassEvidence(cache,publication) {
  const bass=publication?.provenance?.bass_fingerprint;
  if (!bass || (cache?.current_fingerprint && cache.current_fingerprint!==bass)) return false;
  const retained=publication.bass_evidence;
  if (retained) {
    const job=retained.authorityContract?.job;
    return hasRetainedBassEvidence(publication) && retained.jobResultFingerprint===bass &&
      (!job || job.resultFingerprint===bass);
  }
  return resolveBassEvidenceForPublication(cache,bass)?.jobResultFingerprint===bass;
}

export function resolvesSelection(project,version,cache,publication) {
  const bass=publication?.provenance?.bass_fingerprint;
  if (!publication || !version.published_at || publication.published_at!==version.published_at ||
      !version.published_fingerprint || publication.engineering_fingerprint!==version.published_fingerprint ||
      cache?.version_id!==version.id || cache.project_id!==project.id ||
      (cache.account_id && project.account_id!==cache.account_id) ||
      (cache.current_fingerprint && cache.current_fingerprint!==bass)) return false;
  if (publication.publication_contract_version>=2) {
    if (!matchesSelectionInputs(project,version,publication) || !auditPublicationContract(publication).allowed) return false;
    if (!hasSelectedBassEvidence(cache,publication)) return false;
  }
  return true;
}
