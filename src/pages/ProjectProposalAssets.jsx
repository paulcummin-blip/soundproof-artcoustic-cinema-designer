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
import {readPhoto,uploadPhoto,privatePhoto,displayPhotos,releasePhotos,resolvePhotoLayout} from '@/components/library/gallery/privateImage';
import {snapshotIssuedComposition,storeIssuedDocument} from '@/components/library/issuedDocument/recordIssuedExport';
import {proposalPageInventory} from '@/components/proposal/export/composition/proposalCompositionInventory';
import {captureCompositionToPdf} from '@/components/library/compositionCapture';
import * as qaPdf from 'pdfjs-dist';
import workerUrlQA from 'pdfjs-dist/build/pdf.worker.min.js?url';
const versionsQA=['6b2d6c3b282be60cdd9b4fd1','6b2d6c3bdd579a1618e4c99f'];
const getQA=async (e,q,limit=20)=>{const a=await qaClient.entities[e].filter(q,'-created_date',limit);return Array.isArray(a)?a:a.items};
const fetchQA=async url=>fetch(url,{credentials:'omit',cache:'no-store'});
const digestQA=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
const statusQA=e=>e?.response?.status||e?.status||String(e.message||e.name).split('http')[0].slice(0,110);
function SampleReadCheck({user,projectId}){
 const [log,L]=React.useState(''),[busy,B]=React.useState(false);
 const mine=qaCases.findIndex(([uid,acct,p])=>user?.id===uid && user.account_id===acct && projectId===p);
 if(!['preview--sound-proof-cinema-designer.base44.app','preview-sandbox--6a1166c68ddc81e5ea2cdf6b.base44.app'].includes(location.hostname)||new URLSearchParams(location.search).get('base44_data_env')!=='dev'||!(user?.role==='admin'||(user?.role==='user'&&mine>=0)))return null;
 async function run(admin=false){
  B(true);let lines=[];const out=x=>{lines.push(x);L(lines.join(' • '))};
  const links=[];
  const addLink=async (name,url)=>{
    const r=await fetchQA(url);if(!r.ok)throw Error('HTTP '+r.status);
    const blob=await r.blob();
    out(name+' signed omit '+r.status+' '+blob.size+' bytes');
    links.push({name,url,t:Date.now()});return blob;
  };
  let items;
  try {
   const me=await qaClient.auth.me();
   if(me.id!==user.id||me.role!==user.role||(!admin&&(mine<0||me.account_id!==user.account_id)))throw Error('Wrong user');
   out('Auth '+me.role+' '+(admin?'QA':mine?'B':'A'));
   if(admin){
    if(me.role!=='admin'||!qaCases.some(a=>a[2]===projectId)||new URLSearchParams(location.search).get('base44_data_env')!=='dev')throw Error('stop');
    const rows=await getQA('ProposalAsset',{},500);
    out('Total '+rows.length+' marketing '+rows.filter(a=>a.artcoustic_library_id).length+' public customer '+rows.filter(a=>!a.artcoustic_library_id&&!privatePhoto(a.file_url)).length);
    const artRows=await getQA('ArtcousticImage',{},500);
    for(const old of rows.filter(a=>!a.artcoustic_library_id&&!privatePhoto(a.file_url))){
      const project=(await getQA('Project',{id:old.project_id}))[0];
      let u;try{u=new URL(old.file_url)}catch{}
      const match=artRows.some(a=>a.file_url===old.file_url);
      out('Legacy '+old.id+' project '+old.project_id+' parent '+(project?.account_id===old.account_id)+' matches art '+match+' host '+(u?.hostname||'embedded')+' QA '+/^QA/.test(project?.name));
      if(match || !project || project.account_id!==old.account_id || !old.account_id || rows.length>=500 || artRows.length>=500 || !/^https:$/.test(u?.protocol)||!['media.base44.com','base44.app','base44.com'].includes(u?.hostname))continue;
      const resp=await fetchQA(old.file_url);
      const pic=await resp.blob();
      out('Legacy probe '+resp.status+' '+pic.size+' '+pic.type);
      if(!resp.ok||!pic.type.startsWith('image/')||pic.size>10000000)continue;
      const ref=await uploadPhoto(qaClient,old.project_id,new File([pic],'gallery.'+pic.type.slice(6),{type:pic.type}));
      const [binding]=await getQA('PrivateProjectImage',{id:ref.split(':')[1].split('.')[0],project_id:old.project_id,account_id:old.account_id});
      if(!binding)throw Error('No receipt');
      const link=(await qaClient.integrations.Core.CreateFileSignedUrl({file_uri:binding.file_uri,expires_in:60})).signed_url;
      const proof=await (await fetchQA(link)).blob();
      const expected=await digestQA(pic);
      if(await digestQA(proof)!==expected)throw Error('Copy mismatch');
      const [latest]=await getQA('ProposalAsset',{id:old.id,project_id:old.project_id,account_id:old.account_id});
      if(latest.file_url!==old.file_url||latest.updated_date!==old.updated_date||latest.artcoustic_library_id)throw Error('Changed');
      await qaClient.entities.ProposalAsset.update(old.id,{file_url:ref});
      const [saved]=await getQA('ProposalAsset',{id:old.id,project_id:old.project_id,account_id:old.account_id});
      if(await digestQA(await readPhoto(qaClient,saved))!==expected)throw Error('Read-back mismatch');
      out('Legacy matched and verified');
    }
    const final=await getQA('ProposalAsset',{},500);
    out('After private '+final.filter(a=>privatePhoto(a.file_url)).length+' legacy '+final.filter(a=>!a.artcoustic_library_id&&!privatePhoto(a.file_url)).length);
    return out('Done');
   } else {
    const [uid,acct,p,t,pr,id]=qaCases[mine],versionId=versionsQA[mine];
    const [oth,acct2,p2,t2,pr2,id2]=qaCases[1-mine];
    const own={project_id:p,account_id:acct},name=mine?'Blue':'Amber';
    const [v]=await getQA('ProjectVersion',{id:versionId,project_id:p});
    if(!v||v.id!==versionId)throw Error('version');
    out('Version '+(v.published_fingerprint?'published':'no engineering'));
    const [asset]=await getQA('ProposalAsset',{...own,id});
    if(!asset||asset.artcoustic_library_id||asset.id!==id||asset.account_id!==acct)throw Error('QA record');
    let expected;
    if(!privatePhoto(asset.file_url)){
      const pic=await (await fetchQA(asset.file_url)).blob();
      if(pic.size!==(mine?1639:1786))throw Error('wrong size');
      expected=await digestQA(pic);
      out('Original '+pic.type+' '+pic.size);
      const file=new File([pic],name+'.png',{type:pic.type});
      const ref=await uploadPhoto(qaClient,p,file);
      out('Private upload OK');
      const [current]=await getQA('ProposalAsset',{...own,id});
      if(current.file_url!==asset.file_url)throw Error('changed');
      await qaClient.entities.ProposalAsset.update(id,{file_url:ref});
      out('Rebound QA photo');
    }
    const [row]=await getQA('ProposalAsset',{...own,id});
    if(!privatePhoto(row.file_url))throw Error('Wrong binding');
    items=await displayPhotos(qaClient,p,[row]);
    const layout=resolvePhotoLayout({cover:{source:'project',id,url:row.file_url}},items);
    const pic=await (await fetch(layout.cover.url)).blob();
    const mark=await digestQA(pic);
    if(expected&&expected!==mark)throw Error('Bytes changed');
    out('Photo verified '+mark.slice(0,12)+' '+pic.size);
    const bmp=await createImageBitmap(pic);
    const c=document.createElement('canvas');c.width=4;c.height=4;const ctx=c.getContext('2d');ctx.drawImage(bmp,0,0,4,4);
    const rgb=Array.from(ctx.getImageData(2,2,1,1).data).slice(0,3);
    out('Colour '+rgb.join('/'));
    for(const [action,params] of [['other',{project_id:p2,asset_id:id2}],['mixed',{project_id:p,asset_id:id2}]]){
     try {let r=await qaClient.functions.invoke('privateProjectImage',{action:'read',...params});out(action+' UNEXPECTED '+r.status)}
     catch(e){out(action+' image '+statusQA(e))}
    }
    out('Other rows '+(await getQA('ProposalAsset',{project_id:p2,id:id2})).length+' PDFs '+(await getQA('ProjectAssetExport',{project_id:p2})).length+' bindings '+(await getQA('PrivateProjectImage',{project_id:p2})).length);
    const records=await getQA('ProjectAssetExport',own);
    for(const [type,source] of [['project',t],['proposal',pr]]){
      try{
      const original=records.find(r=>r.id===source);
      if(!original)throw Error('no source');
      const isReport=type==='project',label=isReport?'Technical Report':'Client Proposal';
      const filename='SP-Private-'+name+'-'+type+'.pdf';
      let record=records.find(r=>r.filename===filename);
      let hash;
      if(!record){
        out('Capturing '+label);
        const root=document.createElement('div');
        root.className=isReport?'client-report-root':'proposal-print-portal';
        root.dataset.browserComposed='true';
        const page=document.createElement('section');root.append(page);
        page.className=isReport?'client-report-page':'proposal-print-cover';
        page.style.cssText='width:'+(isReport?186:210)+'mm;height:'+(isReport?273:297)+'mm;box-sizing:border-box;background:white;color:#22352d;padding:16mm;font-family:Arial,sans-serif;display:block';
        page.innerHTML='<p style="letter-spacing:3px;font-size:12pt">SOUND PROOF   /   PREVIEW</p><h1 style="margin:12mm 0;font-size:24pt">'+label+'</h1><p style="font-size:18pt">QA '+name+' · Original Design</p><img alt="Private test swatch" style="display:block;width:125mm;height:90mm;object-fit:contain;margin:15mm auto" /><p style="font-size:12pt">Private image check · '+mark.slice(0,12)+'</p><p style="font-size:11pt;margin-top:5mm">Sample for access testing only. No client or engineering assessment.</p>';
        page.querySelector('img').src=layout.cover.url;
        root.dataset.compositionInventory=JSON.stringify(proposalPageInventory(root));
        const snapshot=snapshotIssuedComposition(type,root);
        const artifact=await captureCompositionToPdf(snapshot);
        if(artifact.pageCount!==1)throw Error('wrong count');
        hash=await digestQA(artifact.blob);
        out('Rendered '+artifact.blob.size);
        const result=await storeIssuedDocument({identity:{projectId:p,accountId:acct,versionId,selectedVersionIds:[versionId],documentType:type,title:'QA '+name+' · '+label+' · private photo check',filename,sourceRecordId:original.source_record_id,sourceStatusAtExport:'missing_source'},snapshot:{...snapshot,reviewedPdf:artifact}});
        record=result.record;
      }
      const [saved]=await getQA('ProjectAssetExport',{...own,id:record.id});
      if(!saved?.file_uri||saved.filename!==filename)throw Error('no saved PDF');
      const b=await addLink(type,await resolveIssuedDocumentUrl(saved));
      const check=await digestQA(b);if(hash&&check!==hash)throw Error('hash mismatch');
      qaPdf.GlobalWorkerOptions.workerSrc=workerUrlQA;
      const pdf=await qaPdf.getDocument({data:await b.arrayBuffer(),isEvalSupported:false}).promise;
      const sheet=await pdf.getPage(1),viewport=sheet.getViewport({scale:0.7});
      const canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;
      const context=canvas.getContext('2d');
      await sheet.render({canvasContext:context,viewport}).promise;
      const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
      let n=0;for(let j=0;j<pixels.length;j+=4)if(rgb.every((ch,k)=>Math.abs(pixels[j+k]-ch)<12))n++;
      out(type+' id '+saved.id+' '+check.slice(0,12)+' pages '+pdf.numPages+' matching pixels '+n);
      await pdf.destroy();
      }catch(e){out(type+' ERR '+statusQA(e)+' '+(e?.detail||'').slice(0,80))}
    }
   }
   if(links.length){
     out('Waiting for expiry');
     await new Promise(r=>setTimeout(r,70000));
     for(const {name,url,t} of links){
       try{const res=await fetchQA(url);out(name+' '+Math.floor((Date.now()-t)/1000)+'s HTTP '+res.status)}catch{out(name+' fetch blocked')}
     }
     if(!admin){
       const [row]=await getQA('ProposalAsset',{project_id:projectId,id:qaCases[mine][5]});
       out('Reopen '+(await readPhoto(qaClient,row)).size);
     }
   }
   out('Finished');
  } catch(e){out('Stopped '+statusQA(e))}finally{releasePhotos(items);B(false)}
 }
 return <div><button disabled={busy} onClick={()=>run(user.role==='admin')}>{user.role==='admin'?'Protect remaining test photos':'Verify private samples'}</button><p>{log}</p></div>
}
