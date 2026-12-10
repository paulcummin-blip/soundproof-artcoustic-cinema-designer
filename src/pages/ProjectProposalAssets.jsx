import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { isPilotRecipient, isSharedProject, subscribeSharedProjects } from '@/components/state/sharedProjectStore';
import { useCanonicalProject } from '@/components/state/projectHydrationStore';
import ProjectVersionIdentityLine from '@/components/projects/ProjectVersionIdentityLine';
import ProjectLibraryTabs, { PROJECT_LIBRARY_TAB } from '@/components/library/ProjectLibraryTabs';
import ProjectLibraryImagesSection from '@/components/library/ProjectLibraryImagesSection';
import ProjectLibraryReportsSection from '@/components/library/ProjectLibraryReportsSection';
import ProjectLibraryProposalsSection from '@/components/library/ProjectLibraryProposalsSection';
import ProjectLibraryStorageDiagnostics from '@/components/library/ProjectLibraryStorageDiagnostics';
import LibraryReadError from '@/components/library/LibraryReadError';
import useProjectLibraryAssets from '@/components/library/useProjectLibraryAssets';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

/**
 * Project Library — the active project's own library.
 *
 * Holds the project's images, the reports it currently holds, and the PDFs that
 * were exported and issued. It is scoped to the project that is open: images
 * upload straight into it, and reports and proposals are still created, edited
 * and regenerated where they live. The Library keeps the fixed documents.
 *
 * The section shown and the version section scrolled to can be requested in the
 * URL (?tab=reports&versionId=…), which is how a report opened from here brings
 * the designer back to the place they left. Both are read-only presentation.
 */
export default function ProjectProposalAssets() {
  const { user } = useAuth();
  const canonical = useCanonicalProject();
  const shared = React.useSyncExternalStore(subscribeSharedProjects, () => isSharedProject(canonical.projectId));
  return <ProjectLibrary key={JSON.stringify([user?.id, user?.account_id, canonical.projectId, shared])}
    user={user} canonical={canonical} />;
}

function ProjectLibrary({ user, canonical }) {
  const projectId = user?.id ? canonical.projectId : null;
  const activeVersionId = canonical.identity?.activeVersionId || null;
  const accountId = user?.access_context?.account?.id || user?.account_id || null;

  // A report opened from this Library comes back here carrying the tab and the
  // version it belongs to (?tab=reports&versionId=…), so the designer lands on
  // the same version's section rather than at the top of the images tab. The
  // Library is opened without those parameters in every other route, so the
  // default section is unchanged.
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(
    searchParams.get('tab') === PROJECT_LIBRARY_TAB.REPORTS
      ? PROJECT_LIBRARY_TAB.REPORTS
      : PROJECT_LIBRARY_TAB.IMAGES,
  );
  const focusVersionId = searchParams.get('versionId');
  const library = useProjectLibraryAssets({ projectId, activeVersionId, recipient: isPilotRecipient(user) });

  // Bring the returned version's section into view once its rows are loaded.
  useEffect(() => {
    if (!focusVersionId || library.loading || activeTab !== PROJECT_LIBRARY_TAB.REPORTS) return;
    const section = Array.from(document.querySelectorAll('[data-library-version]'))
      .find((element) => element.getAttribute('data-library-version') === focusVersionId);
    if (section) section.scrollIntoView({ block: 'start' });
  }, [focusVersionId, library.loading, activeTab]);

  return (
    <div className="min-h-screen bg-[#F5F4F0] p-6 lg:p-8">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8">
          <h1
            className="text-2xl font-bold text-[#1B1A1A]"
            style={{ fontFamily: REPORT_FONT_BODY }}
          >
            Project Library
          </h1>
          <p className="text-sm text-[#625143] mt-1">
            Every project-facing asset in one place: images, the reports this version holds, and the PDFs that have
            been exported and issued.
          </p>
          {/* Confirms which project and version these assets belong to. */}
          <ProjectVersionIdentityLine className="mt-3" />
        </div>

        {/* Master admin only: this session's failed Project Library storage
            attempts, each with the exact rejection the backend returned. It
            renders nothing for anyone else, and nothing when the session has had
            no failure. */}
        <ProjectLibraryStorageDiagnostics className="mb-6" />

        <ProjectLibraryTabs active={activeTab} onChange={setActiveTab} />

        {activeTab === PROJECT_LIBRARY_TAB.IMAGES && (
          <ProjectLibraryImagesSection
            projectId={projectId}
            accountId={accountId}
            activeVersionId={activeVersionId}
            versionNameById={library.versionNameById}
            versions={library.versions}
          />
        )}

        {activeTab === PROJECT_LIBRARY_TAB.REPORTS && (
          library.loading ? (
            <p className="text-sm text-[#8A8477] py-16 text-center" style={{ fontFamily: REPORT_FONT_BODY }}>
              Loading saved reports…
            </p>
          ) : library.error && library.versions.length === 0 ? (
            <LibraryReadError onRetry={() => library.reload()} />
          ) : (
            <>
              {library.error && library.versions.length > 0 && (
                <LibraryReadError onRetry={() => library.reload()} variant="banner" />
              )}
              <ProjectLibraryReportsSection
                projectId={projectId}
                versions={library.versions}
                versionById={library.versionById}
                versionNameById={library.versionNameById}
                liveReports={library.liveReports}
                reportExports={library.reportExports}
                collisions={library.collisions}
              />
            </>
          )
        )}

        {activeTab === PROJECT_LIBRARY_TAB.PROPOSALS && (
          library.loading ? (
            <p className="text-sm text-[#8A8477] py-16 text-center" style={{ fontFamily: REPORT_FONT_BODY }}>
              Loading issued proposals…
            </p>
          ) : library.error && library.proposalExports.length === 0 ? (
            <LibraryReadError onRetry={() => library.reload()} />
          ) : (
            <>
              {library.error && library.proposalExports.length > 0 && (
                <LibraryReadError onRetry={() => library.reload()} variant="banner" />
              )}
              <ProjectLibraryProposalsSection
                proposalExports={library.proposalExports}
                versionById={library.versionById}
                versionNameById={library.versionNameById}
              />
            </>
          )
        )}
      </div>
    </div>
  );
}