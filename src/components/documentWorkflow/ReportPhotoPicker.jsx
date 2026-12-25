import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { displayPhotos, releasePhotos, readPhoto } from '@/components/library/gallery/privateImage';
import { eligiblePhotos } from './reportPhotoSelection.js';

async function available(projectId, versionId) {
  const rows = await base44.entities.ProposalAsset.filter({ project_id: projectId });
  return eligiblePhotos(Array.isArray(rows) ? rows : rows.items, projectId, versionId);
}

export default function ReportPhotoPicker({ projectId, versionId, ids, onPick }) {
  const [open, toggle] = useState(false);
  const [photos, show] = useState(null);
  useEffect(() => {
    if (!open) return;
    let live = true, held;
    show(null);
    available(projectId, versionId).then(rows => displayPhotos(base44, projectId, rows))
      .then(rows => {
        if (!live) return releasePhotos(rows);
        held = rows;
        show(rows);
      }).catch(() => { if (live) show([]); });
    return () => { live = false; releasePhotos(held); };
  }, [open, projectId, versionId]);

  return <div className="text-xs text-[#213428]">
    <button type="button" className="underline underline-offset-4 py-1" aria-expanded={open}
      onClick={() => toggle(!open)}>
      {ids.length ? ids.length + ' selected for the next Technical Report' : 'Choose photos for the next Technical Report'}
    </button>
    {open && <div className="py-2">
      <p>Selected photos will appear in the PDF when you create a new Technical Report.</p>
      {!photos ? <p>Loading photos…</p> : !photos.length ?
        <p>No private photos available for this design. Check the Project Library.</p> :
        <div className="flex gap-2 flex-wrap mt-2">{photos.map((row,i) =>
          <button type="button" aria-pressed={ids.includes(row.id)} key={row.id}
            onClick={() => onPick(ids.includes(row.id) ? ids.filter(id => id !== row.id) : [...ids,row.id])}
            className="rounded border-2 p-1 aria-pressed:border-[#213428]">
            <img className="w-28 h-20 object-contain" alt={'Project photo '+(i+1)} src={row.file_url}/>
            {ids.includes(row.id) ? '✓ Include' : 'Select'}
          </button>)}</div>}
      {ids.length > 0 && <button type="button" className="mt-2 underline" onClick={() => onPick([])}>Clear selection</button>}
    </div>}
  </div>;
}

// Resolve selected IDs afresh under the viewing account. Only decoded image data
// enters the captured pages. No storage path or short-lived URL goes into the PDF.
async function loadSelected(projectId, versionId, ids) {
  const rows = await available(projectId, versionId);
  const pages = [];
  for (const id of ids) {
    const row = rows.find(item => item.id === id);
    if (!row) throw Error('Unavailable selection');
    const blob = await readPhoto(base44, row);
    const url = await new Promise((resolve,reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 660 / img.naturalWidth, 880 / img.naturalHeight);
    const visual = <div style={{textAlign:'center',paddingTop:'8mm'}}>
      <h2 style={{fontSize:'14pt',letterSpacing:'.09em',marginBottom:'8mm'}}>PROJECT PHOTOGRAPH</h2>
      <img alt="Project photograph" src={url} style={{display:'block',margin:'0 auto',width:img.naturalWidth*scale+'px',height:'auto',maxWidth:'100%'}}/>
    </div>;
    pages.push({ id:'project-photo-'+pages.length, visual, printData:{type:'project-photo'} });
  }
  return pages;
}

export function useReportPhotos(projectId, versionId, selection) {
  const [result, set] = useState(null);
  const key = JSON.stringify([projectId,versionId,selection]);
  useEffect(() => {
    if (!selection?.ids?.length || !versionId) return;
    let live = true;
    if (selection.projectId !== projectId || selection.versionId !== versionId) {
      set({key,failed:true}); return;
    }
    loadSelected(projectId,versionId,selection.ids)
      .then(pages => { if (live) set({key,pages}); })
      .catch(() => { if (live) set({key,failed:true}); });
    return () => { live = false; };
  }, [key,projectId,versionId,selection]);
  if (!selection?.ids?.length) return {pages:[]};
  return result?.key === key ? result : {pending:true};
}
