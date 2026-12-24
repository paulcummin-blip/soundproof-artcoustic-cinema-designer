import ImageProjectPicker, { OtherProjectImages } from '@/components/library/ImageProjectPicker';
import { buildVersionNameMap } from '@/components/library/libraryVersionLabels';
import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { isPilotRecipient, isSharedProject, subscribeSharedProjects } from '@/components/state/sharedProjectStore';
import { useCanonicalProject } from '@/components/state/projectHydrationStore';
import { ArrowLeft } from 'lucide-react';
import { libraryReturnPath } from '@/components/library/libraryNavigation';
import ProjectLibraryTabs, { PROJECT_LIBRARY_TAB } from '@/components/library/ProjectLibraryTabs';
import ProjectLibraryImagesSection from '@/components/library/ProjectLibraryImagesSection';
import ProjectLibraryReportsSection from '@/components/library/ProjectLibraryReportsSection';
import ProjectLibraryProposalsPanel from '@/components/library/ProjectLibraryProposalsPanel';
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
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    requestedTab === PROJECT_LIBRARY_TAB.REPORTS || requestedTab === PROJECT_LIBRARY_TAB.PROPOSALS
      ? requestedTab
      : PROJECT_LIBRARY_TAB.IMAGES,
  );
  const focusVersionId = searchParams.get('versionId');
  const library = useProjectLibraryAssets({ projectId, activeVersionId, recipient: isPilotRecipient(user) });

  const navigate=useNavigate();
  const [other,setOther]=useState(null);
  const [busy,setBusy]=useState(false);
  const origin={id:projectId,name:canonical.identity?.name,client_name:canonical.identity?.clientName,project_reference:canonical.identity?.projectReference};
  const shown=other||origin;
  const entryId=searchParams.get('projectId')===projectId && searchParams.get('from')==='documents' ? searchParams.get('originVersion') : null;
  const returnToDesigner=()=>{
    if(busy) return;
    if(entryId && activeVersionId && entryId!==activeVersionId){
      if(window.confirm('The active design has changed. Open Projects to select the original version?')) navigate('/Projects');
      return;
    }
    navigate(libraryReturnPath(projectId,searchParams));
  };
  const returnName=library.versionNameById.get(entryId||activeVersionId);
  const returnLabel=[origin.name,returnName].filter(Boolean).join(' · ');

  // Bring the returned version's section into view once its rows are loaded.
  useEffect(() => {
    if (!focusVersionId || library.loading || activeTab !== PROJECT_LIBRARY_TAB.REPORTS) return;
    const section = Array.from(document.querySelectorAll('[data-library-version]'))
      .find((element) => element.getAttribute('data-library-version') === focusVersionId);
    if (section) section.scrollIntoView({ block: 'start' });
  }, [focusVersionId, library.loading, activeTab]);

  return (
    <div className="min-h-screen bg-[#F5F4F0] p-4 sm:p-6 lg:p-8">
      <div className="max-w-5xl mx-auto">
        <header className="mb-6 rounded-xl bg-[#213428] px-5 py-5 sm:px-7 sm:py-6 text-white" style={{ fontFamily: REPORT_FONT_BODY }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-base font-bold uppercase tracking-[0.12em] text-[#F5F4F0]">Project Library</h1>
            <button type="button" disabled={busy} onClick={returnToDesigner}
              className="inline-flex items-center gap-2 rounded-lg bg-[#F5F4F0] px-4 py-2.5 text-sm font-bold text-[#213428] hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
              <ArrowLeft size={17} aria-hidden="true" />
              {projectId ? 'Back to Project' : 'Back to Projects'}
            </button>
          </div>
          {projectId && (
            <div className="mt-3">
              <h2 className="text-3xl sm:text-4xl font-bold leading-tight [overflow-wrap:anywhere]">{shown.name}</h2>
              <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3 border-t border-white/25 pt-4">
                {[
                  ['Client', shown.client_name],
                  ['Reference', shown.project_reference],
                  other ? ['Return to', returnLabel] : ['Active design version', library.versionNameById.get(activeVersionId)],
                ].map(([label, value]) => value ? (
                  <div key={label} className="min-w-0 max-w-full">
                    <dt className="text-xs uppercase tracking-[0.1em] text-[#D5DCD2]">{label}</dt>
                    <dd className="mt-0.5 text-lg font-bold [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ) : null)}
              </dl>
            </div>
          )}
        </header>

        {/* Master admin only: this session's failed Project Library storage
            attempts, each with the exact rejection the backend returned. It
            renders nothing for anyone else, and nothing when the session has had
            no failure. */}
        <ProjectLibraryStorageDiagnostics className="mb-6" />
        <SampleReadCheck user={user} projectId={projectId} />

        {!other && <ProjectLibraryTabs active={activeTab} onChange={setActiveTab} disabled={busy} />}

        {activeTab === PROJECT_LIBRARY_TAB.IMAGES && (
          <>
            <ImageProjectPicker origin={origin} selected={other} accountId={accountId} admin={user?.role==='admin'} onSelect={setOther} disabled={busy}/>
            {other ? <OtherProjectImages key={other.id} project={other}>
              {versions=><ProjectLibraryImagesSection projectId={other.id} accountId={other.account_id}
                activeVersionId={other.active_version_id} versions={versions}
                versionNameById={buildVersionNameMap(versions)} onBusy={setBusy}/>}
            </OtherProjectImages> : <ProjectLibraryImagesSection key={projectId}
              projectId={projectId} accountId={accountId} activeVersionId={activeVersionId}
              versionNameById={library.versionNameById} versions={library.versions} onBusy={setBusy}/>}
          </>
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
          <ProjectLibraryProposalsPanel
            projectId={projectId}
            activeVersionId={activeVersionId}
            library={library}
          />
        )}
      </div>
    </div>
  );
}
import {base44 as qaClient} from '@/api/base44Client';
import {resolveIssuedDocumentUrl} from '@/components/library/issuedDocument/issuedDocumentActions';
const qaCases = [
  ['6b2d6b8dcb26a2ba3cf8f2d0','6b2d5f6fd1683aa7554ada76','6b2d6c0a8d4097f2be9c6633','6b2da6b6186a69b66e5f0585','6b2da6b6cfe45dbb7f5422be','6b2da6b7cc49d26c123645b4'],
  ['6b2d6ba44261d8aa0935c11f','6b2d5f8c1cbf7bd7e2788095','6b2d6c0a8d4097f2be9c6634','6b2da6b8a2c77eb42ea8edec','6b2da6b944c1b3beb0285499','6b2da6b9a7092b14ddc49bf0']
];
function SampleReadCheck({user, projectId}) {
  const [log,setLog]=React.useState('');
  const mine=qaCases.findIndex(([uid,account,p])=>user?.id===uid && user.account_id===account && projectId===p);
  if(mine<0 || user.role!=='user'|| !['preview--sound-proof-cinema-designer.base44.app','preview-sandbox--6a1166c68ddc81e5ea2cdf6b.base44.app'].includes(location.hostname) || new URLSearchParams(location.search).get('base44_data_env')!=='dev') return null;
  async function check(){
    let lines=['Test files '+(mine?'B':'A')];
    setLog('Checking');
    try{
      const me=await qaClient.auth.me();
      if(me.id!==user.id || me.role!=='user' || me.account_id!==user.account_id)throw Error();
      for(const index of [mine,1-mine]) {
        const [uid,acct,p,...assets]=qaCases[index];
        for(const [j,id] of assets.entries()){
          const label=(index===mine?'Own ':'Other ')+['report','proposal','image'][j];
          try {
            const entity=j===2?qaClient.entities.ProposalAsset:qaClient.entities.ProjectAssetExport;
            const list=await entity.filter({id,project_id:p},'-created_date',2);
            const rows=Array.isArray(list)?list:list.items;
            if(!rows.length){lines.push(label+' no record');continue}
            const item=rows[0];
            if(rows.length!==1 || item.id!==id||item.project_id!==p||item.account_id!==acct)throw Error();
            if(index!==mine){lines.push(label+' UNEXPECTED READ');continue}
            const url=j===2?item.file_url:await resolveIssuedDocumentUrl(item);
            if(!url || !url.startsWith('https://'))throw Error();
            const r=await fetch(url,{cache:'no-store',credentials:'omit'});
            if(!r.ok){lines.push(label+' HTTP '+r.status);continue}
            const buf=await r.arrayBuffer();
            const format=new TextDecoder().decode(buf.slice(0,5));
            const valid=j===2?r.headers.get('Content-Type')?.startsWith('image/') && (await createImageBitmap(new Blob([buf]))).width>0:format==='%PDF-';
            lines.push(label+' '+(valid?'OK':'INVALID')+' '+buf.byteLength+' bytes '+(j===2?'without credentials':item.file_uri?'private':'public'));
          }catch(e){lines.push(label+' error '+(e.status||e.response?.status||e.name))}
        }
      }
      setLog(lines.join(' • '));
    } catch(e){setLog('Identity check stopped')}
  }
  return <aside><button type="button" disabled={log==='Checking'} onClick={check}>Check sample files</button><p>{log}</p></aside>
}

