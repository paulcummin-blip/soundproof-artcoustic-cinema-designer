import EditingPause from '@/components/roomdesigner/EditingPause';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import { useEditingControl } from '@/components/roomdesigner/useEditingControl';
import React, { useState, useEffect } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import CreateProposalWizard from '@/components/proposal/CreateProposalWizard';
import useProposalEntryContext from '@/components/proposal/wizard/useProposalEntryContext';
import { projectProposalsPath } from '@/components/proposal/proposalRoutes';
import { useActiveProjectId } from '@/components/state/project-session';
import { ChevronLeft } from 'lucide-react';

/**
 * Create Client Proposal.
 *
 * A client proposal belongs to a project, so this flow is entered only from one
 * (System Designer, Project Library or an existing proposal) and always carries
 * that project, and its design version where known. There is no project to pick.
 * Draft and issued proposals are found in the project's Library; a bare link to
 * this path (an older bookmark) simply opens that Library.
 */
export default function ProposalCentre() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeProjectId = useActiveProjectId();

  const urlProjectId = searchParams.get('projectId');
  const urlVersionId = searchParams.get('versionId');
  const regenerateId = searchParams.get('regenerateFrom');
  const isCreate = searchParams.get('create') === '1';
  const wizardRequested = isCreate || !!regenerateId;

  // A regeneration starts from the saved proposal it revises, read by id.
  const [source, setSource] = useState({ id: null, proposal: null, error: null });
  useEffect(() => {
    if (!regenerateId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const page = await base44.entities.Proposal.filter({ id: regenerateId });
        const rows = Array.isArray(page) ? page : (page?.items || []);
        const proposal = rows.find((row) => row.id === regenerateId) || null;
        if (!cancelled) setSource({ id: regenerateId, proposal, error: proposal ? null : 'This proposal could not be found.' });
      } catch (error) {
        if (!cancelled) setSource({ id: regenerateId, proposal: null, error: 'This proposal could not be opened. Please try again.' });
      }
    })();
    return () => { cancelled = true; };
  }, [regenerateId]);
  const regenerateFrom = regenerateId && source.id === regenerateId ? source.proposal : null;
  const regenerateReading = !!regenerateId && source.id !== regenerateId;

  // The project the flow runs in: the saved proposal's own, then the one in the
  // link, then the project the designer has open.
  const entryProjectId = regenerateFrom?.project_id || urlProjectId || activeProjectId || null;
  const entryVersionId = regenerateId ? null : urlVersionId;
  const libraryPath = projectProposalsPath(entryProjectId);

  const shared = isSharedProject(entryProjectId);
  const editing = useEditingControl(shared && wizardRequested ? entryProjectId : null);
  const [openedSharedWizard, setOpenedSharedWizard] = useState(null);
  const wizardScope = entryProjectId + ':' + entryVersionId;
  useEffect(() => {
    if (shared && wizardRequested && editing.projectId === entryProjectId && editing.status === 'editing') {
      setOpenedSharedWizard(wizardScope);
    }
  }, [shared, wizardRequested, editing.projectId, editing.status, entryProjectId, wizardScope]);
  const entryContext = useProposalEntryContext(entryProjectId, entryVersionId);

  const handleCreated = (proposalId) => {
    const params = new URLSearchParams({ proposalId });
    if (shared) {
      params.set('projectId', entryProjectId);
      params.set('versionId', entryVersionId);
      params.set('shared', '1');
    }
    navigate(`/ProposalEditor?${params}`);
  };

  // A bare link, or a create request with no project, never shows a project picker.
  if (!wizardRequested) return <Navigate to={entryProjectId ? libraryPath : '/Projects'} replace />;
  if (!entryProjectId && !regenerateId) return <Navigate to="/Projects" replace />;

  if (shared && (openedSharedWizard !== wizardScope || editing.projectId !== entryProjectId || (editing.status !== 'editing' && !editing.paused))) {
    return <p role="status" className="p-5 text-sm text-[#555650]">{['idle','releasing','acquiring','checking','syncing','editing'].includes(editing.status)
      ? 'Loading' : 'Open the design and take editing control to continue.'}</p>;
  }

  const waiting = regenerateReading || (!regenerateId && entryContext.loading);
  const failure = source.id === regenerateId && source.error ? source.error : (!regenerateId && entryContext.error) || null;

  return (
    <div className="min-h-screen bg-[#FBFAF7]">
      {editing.paused && <EditingPause control={editing} />}
      <div className="max-w-3xl mx-auto px-8 lg:px-0 py-16">
        <button
          onClick={() => navigate(libraryPath)}
          className="flex items-center gap-1.5 text-xs uppercase tracking-[0.18em] text-[#8A8477] hover:text-[#213428] mb-10 transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Project Library
        </button>
        {failure ? <p role="alert">{failure}</p>
          : waiting ? <p role="status">Loading</p>
          : <CreateProposalWizard
            key={regenerateFrom?.id || `${entryContext.projectId || ''}|${entryContext.versionId || ''}`}
            initialProjectId={regenerateFrom?.project_id || entryContext.projectId || null}
            initialVersionId={entryContext.versionId || null}
            onCreated={handleCreated}
            onCancel={() => navigate(libraryPath)}
            regenerateFrom={regenerateFrom}
          />}
      </div>
    </div>
  );
}