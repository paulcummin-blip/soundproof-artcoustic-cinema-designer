// src/components/versions/RoomDesignerVersionBar.jsx
//
// The version identity bar at the top of Room Designer. It answers, at a
// glance: which project is open, which design version is being edited, whether
// that version is the current one, and how to open another version.
//
// Left: the project identity (project, client, reference) from the same
//       authority every other surface uses.
// Right: a consolidated version-management area — a small "Active Design
//        Version" label above the ActiveVersionCard (with the save status
//        rendered inside it, alongside the Current badge) and the Open Version
//        dropdown, grouped tightly so they read as one connected control.
//
// Composition only — the version data and operations come from the one
// useProjectVersions instance the header owns, so no version is read twice.

import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import ProjectIdentityLine from '@/components/projects/ProjectIdentityLine';
import ActiveVersionCard from '@/components/versions/ActiveVersionCard';
import VersionSwitcher from '@/components/versions/VersionSwitcher';
import { formatLibraryDate } from '@/components/library/libraryFormat';
import { isSameVersion } from '@/components/versions/versionSwitchSafety';
import { resolveActiveVersionIdentity, VERSION_IDENTITY } from '@/components/versions/activeVersionIdentity';
import { useLoadedVersionRecord } from '@/components/versions/useLoadedVersionRecord';

export default function RoomDesignerVersionBar({
  projectId = null,
  projectName = null,
  clientName = null,
  projectReference = null,
  loadedVersionId = null,
  versionApi = null,
  autosaveStatus = 'idle',
  onSaveProject = null,
  disabled = false,
}) {
  const location = useLocation();
  const [autoEdit, setAutoEdit] = useState(false);

  const activeVersion = versionApi?.activeVersion || null;
  const activeVersionId = versionApi?.activeVersionId || null;
  const versionsLoading = versionApi?.loading === true;
  const versionList = versionApi?.versions;

  // If the project's version list does not contain the loaded design's version,
  // read that record through the shared single-flight read (the design loader
  // made the same read), so the name never waits on a list that cannot supply it.
  const listLacksLoaded = !!loadedVersionId && !versionsLoading
    && !(Array.isArray(versionList) && versionList.some((v) => isSameVersion(v?.id, loadedVersionId)));
  const fallback = useLoadedVersionRecord({ projectId, versionId: loadedVersionId, needed: listLacksLoaded });

  // One derivation for the name, the Current badge and the loading state.
  // Name the design actually loaded, even if another reader has already
  // discovered a newer active pointer while its design is still loading.
  const identity = resolveActiveVersionIdentity({
    loadedVersionId,
    versions: versionList,
    activeVersionId,
    activeVersion,
    listLoading: versionsLoading,
    listError: versionApi?.error || null,
    fallbackRecord: fallback.record,
    fallbackPending: fallback.pending,
  });
  const displayedVersion = identity.record;
  // "Current" means the design being edited IS the project's active version.
  // When the project's active version has moved on since this design was
  // loaded, the version being edited is a saved version, stated as such. While
  // the project's pointer is unknown neither is claimed (null).
  const isCurrent = identity.isCurrent;

  // A rename can be requested across a version load (a new design option) or
  // from the Projects page. Both ask for the name field directly.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = location.state?.renameVersion === true || params.get('renameVersion') === '1';
    if (!requested || !activeVersionId) return;

    if (params.get('renameVersion') === '1') {
      params.delete('renameVersion');
      const query = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${query ? `?${query}` : ''}`,
      );
    }
    setAutoEdit(true);
  }, [location.state, activeVersionId]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Project identity — inline, no card wrapper */}
      <div className="min-w-0 flex-1">
        <ProjectIdentityLine
          showProject
          orientation="inline"
          projectName={projectName}
          client={clientName}
          reference={projectReference}
          color="#3E4349"
          fontSize={13}
        />
      </div>

      {/* Active design version — consolidated version-management area.
          The save status lives inside the ActiveVersionCard (next to the
          Current badge), and the Open Version dropdown sits beside it so the
          name, badge, save state and switcher read as one connected control. */}
      <div className="flex flex-col gap-1 shrink-0">
        <span
          style={{
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: '#8B8378',
            fontFamily: 'Didact Gothic, sans-serif',
          }}
        >
          Active Design Version
        </span>
        <div className="flex items-center gap-2">
          <div style={{ minWidth: 180 }}>
            <ActiveVersionCard
              versionName={displayedVersion?.version_name || null}
              updatedAt={formatLibraryDate(displayedVersion?.updated_date || displayedVersion?.created_date)}
              isCurrent={isCurrent}
              loading={identity.state === VERSION_IDENTITY.LOADING}
              unavailable={identity.state === VERSION_IDENTITY.UNAVAILABLE}
              onRetry={versionApi?.loadVersions || null}
              disabled={disabled}
              autoEdit={autoEdit}
              onAutoEditHandled={() => setAutoEdit(false)}
              onRename={(name) => versionApi?.renameVersion?.(displayedVersion?.id || activeVersionId, name)}
              autosaveStatus={autosaveStatus}
              compact
            />
          </div>
          <div className="flex items-center shrink-0">
            <VersionSwitcher
              projectId={projectId}
              versionApi={versionApi}
              loadedVersionId={loadedVersionId}
              autosaveStatus={autosaveStatus}
              onSaveProject={onSaveProject}
              disabled={disabled}
            />
          </div>
        </div>
      </div>

      {/* Conflict warning — full width, wraps below the version bar */}
      {autosaveStatus === 'conflict' && (
        <div role="alert" className="w-full text-sm" style={{ color: '#A33A2B' }}>
          {globalThis[`__rdAutosaveRefs_${projectId}`]?.lastError ||
            'Another tab changed this design. Your edits remain here. Review them before reloading the saved version.'}
        </div>
      )}
      {autosaveStatus === 'protected' && (
        <div role="alert" className="w-full text-sm" style={{ color: '#A33A2B' }}>
          {globalThis[`__rdAutosaveRefs_${projectId}`]?.lastError ||
            'This is a protected project and no authorised editing session is active, so saving is paused. Your changes are kept in this browser.'}
        </div>
      )}
    </div>
  );
}