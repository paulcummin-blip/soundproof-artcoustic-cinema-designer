import { hasUnknownInstalledSubwoofer } from "../utils/subwooferDrawingAuthority";
import { PUBLICATION_CONTRACT_VERSION, buildAtomicParameterIndex, auditPublicationContract } from '../../../shared/engineeringPublicationContract.js';
import { publicationSectionReport, RP22_PARAMETER_KEYS } from './publicationGateCore';
import { assessEngineeringReportCompleteness, isExplicitNotApplicable } from '../../../shared/assessmentTerminal.js';
import { statesBassAuthority } from './versionedEngineeringAuthority';
import { bassContractMatchesRequestedP14 } from '../room/bass/completedBassResultPersistence';
import { deriveRequestedCalibrationConfig } from '../room/bass/requestedCalibrationConfig';

export function publicationBassIdentityMatches({ completedBassAuthority, bassFingerprint, designState }) {
  if (!bassFingerprint) return true; // Explicit non-applicability is checked by the existing terminal gates.
  const contract = completedBassAuthority?.contract;
  return completedBassAuthority?.currentFingerprint === bassFingerprint
    && contract?.job?.resultFingerprint === bassFingerprint
    && bassContractMatchesRequestedP14(contract, deriveRequestedCalibrationConfig({ splConfig: designState?.splConfig }));
}

export function engineeringPublicationPreflight({
  projectId, versionId, ready, isPublishable, engineeringSummary,
  engineeringFingerprint, bassReadiness = {}, retainedFromRefresh = false,
  reportSnapshot, designState, versions, completedBassAuthority, minimumSystemMet,
}) {
  const bassReady = bassReadiness.ready === true || retainedFromRefresh === true;
  const candidate = {
    engineering_fingerprint: engineeringFingerprint, published_at: 'preflight',
    engineering_summary: engineeringSummary, report_snapshot: reportSnapshot,
    publication_contract_version: PUBLICATION_CONTRACT_VERSION,
    ...versions, provenance: { bass_fingerprint: bassReadiness.fingerprint },
  };
  candidate.parameter_index = buildAtomicParameterIndex(candidate);
  const contract = auditPublicationContract(candidate);
  const sectionReport = publicationSectionReport(candidate, {
    project: { roomDims: designState?.roomDims,
      screen_size: designState?.screen?.visibleWidthInches,
      manual_width_m: designState?.screen?.manualWidthM,
      tv_width_mm: designState?.screen?.tvWidthMm },
    bassAuthorityAvailable: bassReady,
  });
  const parameters = engineeringSummary?.parameterAuthority || {};
  const terminal = assessEngineeringReportCompleteness(engineeringSummary);
  const provisional = [...new Set([...terminal.missingParameterKeys, ...terminal.incompleteSeatParameterKeys])];

  const bassReason = bassReadiness.detail || bassReadiness.reason || 'bass authority unavailable';
  const gates = [
    ...(reportSnapshot?.capture_missing || []).map(reason => ({ key:reason, label:reason, ok:false })),
    ...contract.missing.map(reason => ({ key:reason, label:reason, ok:false })),
    { key: 'version', label: 'Project and selected version', ok: !!projectId && !!versionId },
    { key: "subwoofer_geometry", label: "Select a known subwoofer product for every enabled cabinet", ok: !hasUnknownInstalledSubwoofer(designState?.subwooferInstances) },
    ...(minimumSystemMet === undefined ? [] : [{ key: 'minimum_system', label: 'Select the front speakers, surrounds and at least one subwoofer', ok: minimumSystemMet === true }]),
    { key: 'hydration', label: 'Version loaded and minimum system selected', ok: ready === true },
    { key: 'rp22_terminal', label: 'RP22 P1–P21 terminal (verified bass or explicit N/A)', ok: provisional.length === 0, detail: provisional.join(', ') },
    { key: 'bass_current', label: 'Current verified bass / P19', ok: bassReady, detail: bassReady ? null : bassReason },
    ...(completedBassAuthority !== undefined ? [{ key: 'bass_identity', label: 'Completed bass assessment matches the selected target', ok: publicationBassIdentityMatches({ completedBassAuthority, bassFingerprint: bassReadiness.fingerprint, designState }), detail: 'Wait for the selected target assessment to settle, then retry.' }] : []),
    { key: 'p20_available', label: 'P20 seat results available', ok: isExplicitNotApplicable(parameters.p20) || engineeringSummary?.project?.reportCounts?.seatResultsByParameter?.p20?.some(row => row?.status === 'scored') === true },
    { key: 'design_rating', label: 'Publishable settled design rating', ok: isPublishable === true },
    { key: 'bass_summary', label: 'Bass results in engineering summary', ok: statesBassAuthority(engineeringSummary) },
    ...sectionReport.items.filter(item => item.key !== 'published_at'),
  ];
  const missing = gates.filter(item => !item.ok);
  return {
    ready: missing.length === 0, gates, missing,
    assessmentComplete: terminal.complete && bassReady,
    reason: missing.map(item => item.label + (item.detail ? ': ' + item.detail : '')).join('; '),
    action: bassReady ? 'Publish Assessment' : 'Verify Bass / Complete P19',
    p19Blocks: !bassReady && bassReadiness.reason === 'not-verified',
  };
}
