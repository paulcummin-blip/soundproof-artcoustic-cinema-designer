/**
 * proposalExportSource.js
 * ----------------------
 * The source identity a proposal is issued under, resolved at export time.
 *
 * A proposal does not calculate its own freshness: the existing proposal source
 * authority decides whether the versions it was built from still hold the saved
 * reports it needs and whether their published engineering result has moved on.
 * This module only reads what that authority needs, at the moment of export, so
 * the issued document records the state it was actually issued in.
 *
 * Reads only. Nothing here writes, regenerates or recalculates.
 */

import {isSharedProject,getSharedReadContext} from '@/components/state/sharedProjectStore';
import {requestReadiness} from '@/components/proposal/sourceAuthority/sharedReadinessQueue';
import { base44 } from '@/api/base44Client';
import { selectCanonicalReportSnapshot } from '@/components/report/reportSnapshotCanonical';
import {
  proposalVersionIds,
} from '@/components/proposal/library/proposalSourceState';

import { resolveProposalPublicationSource } from '@/components/proposal/library/proposalPublicationSource';
import { fetchDurablePublication } from '@/components/engineering/versionedEngineeringAuthority';

const LAYER_ONE_REPORT_TYPES = ['project'];

const asItems = (result) => (Array.isArray(result) ? result : (result?.items || []));

/**
 * @param {Object} proposal
 * @returns {Promise<{selectedVersionIds: string[], versionId: string|null,
 *                    sourceFingerprints: Object, sourceStatusAtExport: string}>}
 */
export async function resolveProposalExportSource(proposal) {
  const versionIds = proposalVersionIds(proposal);
  const base = {
    sourceRecordId: proposal?.id || null,
    selectedVersionIds: versionIds,
    versionId: versionIds.length === 1 ? versionIds[0] : null,
    sourceFingerprints: {
      engineeringFingerprint: proposal?.engineering_snapshot?.identity?.engineeringFingerprint
        || proposal?.engineering_snapshot?.engineeringFingerprint || null,
    },
    sourceStatusAtExport: 'current',
  };

  if (versionIds.length === 0) return base;

  const shared = isSharedProject(proposal.project_id);
  if(shared && versionIds.length!==1)throw new Error('Choose one shared design.');
  const check = shared ? await requestReadiness(proposal.project_id,versionIds[0],getSharedReadContext,
    async ()=>(await base44.functions.invoke('readIssuedProjectDocuments',{
      project_id:proposal.project_id,version_id:versionIds[0],purpose:'proposal_readiness',
    })).data) : null;
  const [versionRecords, snapshotRecords] = check ? [[check.version],check.snapshots] : await Promise.all([
    base44.entities.ProjectVersion.filter({ id: { $in: versionIds } }),
    base44.entities.ReportSnapshot.filter(
      { version_id: { $in: versionIds }, report_type: { $in: LAYER_ONE_REPORT_TYPES } },
      // The canonical rule judges a row's evidence before its date, so the fields
      // it judges are read with the fingerprints it compares.
      {
        fields: [
          'version_id', 'report_type', 'source_fingerprints', 'payload',
          'report_schema_version', 'generated_at', 'updated_date', 'created_date',
        ],
        limit: 50,
      },
    ),
  ]);

  const versionsById = new Map(asItems(versionRecords).map((version) => [version.id, version]));
  const savedReportsByVersionId = new Map();
  asItems(snapshotRecords).forEach((snapshot) => {
    const entry = savedReportsByVersionId.get(snapshot.version_id) || {};
    // The CANONICAL report of each type — the same rule the report pages, the
    // Library and the proposal gate apply, so an issued document is judged against
    // the report the app actually shows for that version.
    entry[snapshot.report_type] = selectCanonicalReportSnapshot(
      [entry[snapshot.report_type], snapshot].filter(Boolean),
      {
        currentFingerprint: versionsById.get(snapshot.version_id)?.published_fingerprint || null,
      },
    );
    savedReportsByVersionId.set(snapshot.version_id, entry);
  });

  const sourceState = await resolveProposalPublicationSource({
    proposal,
    versionsById,
    savedReportsByVersionId,
    readPublication: fetchDurablePublication,
  });

  // A current report cannot make an older proposal current. Compare the
  // proposal's frozen fingerprint, never stamp it with the latest version's.
  if (versionIds.length === 1 && sourceState.state === 'current') {
    if (!sourceState.frozenProposalMatchesCurrent) sourceState.state = 'source_changed';
  }

  return {
    ...base,
    // 'current' | 'source_changed' | 'missing_source' — the same vocabulary the
    // issued document records.
    sourceStatusAtExport: sourceState.state,
    sourceFingerprints: {
      engineeringFingerprint: sourceState.state === 'current' ? base.sourceFingerprints.engineeringFingerprint : null,
    },
  };
}

export default resolveProposalExportSource;