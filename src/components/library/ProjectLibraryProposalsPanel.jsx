/**
 * ProjectLibraryProposalsPanel
 * ----------------------------
 * The project's Client Proposals, in one place: the one action to create a new
 * proposal, the proposals still being worked on (drafts and editable revisions),
 * and the PDFs that have been issued. Creating, editing and retrieving a proposal
 * all happen inside the project the designer already has open.
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Plus } from 'lucide-react';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import ProposalLibraryTab from '@/components/proposal/library/ProposalLibraryTab';
import { createProposalPath, regenerateProposalPath } from '@/components/proposal/proposalRoutes';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';
import LibraryReadError from './LibraryReadError';
import ProjectLibraryProposalsSection from './ProjectLibraryProposalsSection';

function SharedDrafts({projectId,versionId,issued}) {
  const navigate=useNavigate();
  const [state,set]=React.useState(null);
  const [attempt,retry]=React.useReducer(n=>n+1,0);
  React.useEffect(()=>{
    let active=true;
    set(null);
    if (!versionId) return;
    base44.functions.invoke('readSharedProposalDocument',{action:'list_drafts',project_id:projectId,version_id:versionId})
      .then(({data})=>{
        if (!Array.isArray(data?.drafts) || data.drafts.some(d=>!d.id || d.project_id!==projectId || d.version_id!==versionId))
          throw Error('Drafts unavailable.');
        if (active) set({drafts:data.drafts});
      }).catch(()=>{if(active)set({error:true});});
    return ()=>{active=false;};
  },[projectId,versionId,attempt]);
  if (!versionId) return null;
  if (!state) return <p role="status" className="text-sm text-[#625143]">Loading drafts…</p>;
  if (state.error) return <LibraryReadError onRetry={retry}/>;
  const drafts=state.drafts.filter(d=>!issued.some(x=>x.record.source_record_id===d.id));
  if (!drafts.length) return null;
  return <section aria-label="Saved drafts" className="divide-y border-y border-[#e0ded7]">
    {drafts.map(d=><div key={d.id} className="flex items-center justify-between gap-3 py-4">
      <div><div className="text-xs text-[#625143]">Draft</div>{d.title||'Client Proposal'}</div>
      <button type="button" className="bg-[#213428] text-white text-sm px-4 py-2" onClick={()=>{
        const params=new URLSearchParams({proposalId:d.id,projectId,versionId,shared:'1'});
        navigate('/ProposalEditor?'+params.toString());
      }}>Open draft</button>
    </div>)}
  </section>;
}

export default function ProjectLibraryProposalsPanel({ projectId, activeVersionId, library }) {
  const navigate = useNavigate();

  const create = () => navigate(createProposalPath({
    projectId,
    versionId: activeVersionId,
    shared: isSharedProject(projectId),
  }));
  const regenerate = (proposal) => navigate(regenerateProposalPath({
    proposalId: proposal.id,
    projectId: proposal.project_id || projectId,
  }));

  return (
    <div className="space-y-12">
      <div className="flex items-center justify-between gap-6">
        <p className="text-sm text-[#625143]" style={{ fontFamily: REPORT_FONT_BODY }}>
          Edit an existing proposal, or create a new one.
        </p>
        {projectId && (
          <button
            type="button"
            onClick={create}
            className="flex items-center gap-2 px-6 py-3 text-xs uppercase tracking-[0.14em] text-white shrink-0 transition-colors hover:bg-[#3E4349]"
            style={{ backgroundColor: '#213428', fontFamily: REPORT_FONT_BODY }}
          >
            <Plus className="w-3.5 h-3.5" />
            Create Client Proposal
          </button>
        )}
      </div>

      {projectId && (isSharedProject(projectId)
        ? <SharedDrafts key={projectId+':'+activeVersionId} projectId={projectId}
            versionId={activeVersionId || (library.versions.length===1 ? library.versions[0].id : null)}
            issued={library.proposalExports}/>
        : <ProposalLibraryTab projectId={projectId} onCreateProposal={create} onRegenerate={regenerate} />)}

      {library.loading ? (
        <p className="text-sm text-[#8A8477] py-10 text-center" style={{ fontFamily: REPORT_FONT_BODY }}>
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
      )}
    </div>
  );
}