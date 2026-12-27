import {APPROVED_DEALER_BRANDING} from '@/components/account/defaultDealerBranding';
import { mentionsCost } from '../proposalVoice.js';
import { resolvePhotoLayout } from '@/components/library/gallery/privateImage';
import {visiblePhotoCaption} from '../images/visiblePhotoCaption.js';
import {photoSpaces,designInterior} from './photoSpaces';
import {captureDocumentHtml,captureStylesMarkup} from '@/components/library/compositionCapture';
import {snapshotIssuedComposition} from '@/components/library/issuedDocument/recordIssuedExport';
import {preparePrintDocument,describePrintReadinessFailure} from '@/components/report/printReadiness';
import {composeBrowserProposal} from '../export/browserProposalComposition';
import {findPrintNode} from '../export/proposalPrintWindow';

const normal=s=>String(s||'').replace(/\s+/g,' ').trim().normalize('NFKC');
export const splitCopy=text=>String(text||'').split(/\n{2,}/);
export function photoStyle(photo){
 if(!photo)return {};
 const anchor=photo.x+'% '+photo.y+'%';
 const amount=1-1/photo.zoom;
 return {objectFit:'cover',objectPosition:anchor,transformOrigin:anchor,transform:'scale('+photo.zoom+')',
 clipPath:'inset('+[photo.y,100-photo.x,100-photo.y,photo.x].map(x=>x*amount+'%').join(' ')+')'};
}
export function applyPhotos(root,layout){
 const photos=[...root.querySelectorAll('img[data-photo-slot]')];
 const selected=JSON.parse(root.dataset.selectedImages||'[]');
 const substitutions=new Map();
 for(const [slot,edit] of Object.entries(layout)){
  if(slot.startsWith('slot-extra-')||slot==='slot-design-interior')continue;
  const img=photos.find(x=>x.dataset.photoSlot===slot);
  if(!img)throw Error('A selected photograph moved. Restore the image layout before finishing.');
  if(edit.url){
   substitutions.set(img.getAttribute('src'),edit.url);
   img.src=edit.url;
   const figure=img.closest('figure');
   const label=figure?.querySelector('figcaption');
   const caption=visiblePhotoCaption(edit.source==='project'?edit.caption||'':'Artcoustic imagery (illustrative)');
   if(!caption)label?.remove();
   else if(figure){
    const next=label||img.ownerDocument.createElement('figcaption');
    if(!label){next.className='pp-media__caption';figure.append(next);}
    next.textContent=caption;
   }
   img.alt=edit.source==='project'?edit.caption||'Project photograph':'Artcoustic imagery';
  }
  Object.assign(img.style,photoStyle(edit));
  if(img.dataset.presentation!=='detail'&&img.dataset.purpose!=='layout_drawing'){
    img.dataset.crops='yes';
    img.style.setProperty('object-fit','cover','important');
  }
  img.dataset.zoom=String(edit.zoom);
 }
 root.dataset.selectedImages=JSON.stringify(selected.map(url=>substitutions.get(url)||url));
}
export async function prepareReview({frame,proposal,documentType,layer,projectPhotos=[],records=[],onSelect,position,valid}){
 const source=findPrintNode();
 if(!source)throw Error('The document has not opened yet. Try again.');
 const styles=captureStylesMarkup(document);
 const clone=source.cloneNode(true);
 const layout=resolvePhotoLayout(JSON.parse(layer.photo_layout||'{}'),projectPhotos);
 // Resolve automatic publication art once, before measuring. Preserve project
 // photos, explicit designer selections, drawings and saved crops.
 const stock=records.filter(r=>r.file_url&&!r.archived);
 const rooms=stock.filter(r=>r.category==='cinema'&&!r.product_model&&
   !/spitfire|sub\s*\d|loudspeaker|evolve|detail|equipment|product|speaker wall/i.test([r.name,r.file_name].join(' ')))
   .sort((a,b)=>String(a.file_name||a.name).localeCompare(String(b.file_name||b.name),'en',{numeric:true}));
 const used=new Set([...clone.querySelectorAll('img')].map(i=>i.getAttribute('src')));
 const automatic={};
 const glance=clone.querySelector('.pp-cinema');
 const drawing=glance && proposal ? import('../print/glanceRoomView.js')
   .then(module=>module.roomIllustration(proposal))
   .catch(()=>null) : null;
 const ending=clone.querySelector('.pp-closing img, .pp-media--closing-feature img, [data-editorial-section="overall_design"] figure img, [data-editorial-section="conclusion"] figure img');
 if(ending){
   const src=ending.getAttribute('src');
   const original=projectPhotos.find(a=>a.file_url===src);
   const library=stock.find(r=>r.file_url===src||r.id===original?.artcoustic_library_id);
   const slot=ending.dataset.photoSlot||'slot-closing-room';
   const art=ending.dataset.stock==='yes'||library||original?.artcoustic_library_id||original?.artcoustic_label;
   // A presentation preset such as whole_room does not identify the subject of a catalogue product.
   const product=library?.category==='product'||library?.category==='detail'||/Artcoustic (product|detail) photography/i.test(ending.alt);
   const protectedPhoto=original?.privateReference||original?.comparison_group||(original?.image_purpose==='whole_room'&&!product)||
     ending.dataset.purpose==='layout_drawing'||ending.dataset.presentation==='detail'||original?.section_target==='overall_design'||original?.section_target==='conclusion';
   if(art&&!protectedPhoto&&!rooms.includes(library)){
     ending.dataset.photoSlot=slot;
     ending.style.setProperty('width','100%','important');
     ending.style.setProperty('height','124mm','important');
     ending.style.setProperty('max-height','none','important');
   }
   if(art&&!protectedPhoto&&!layout[slot]?.id&&!layout[slot]?.url&&!rooms.includes(library)){
     // An approved wide cinema view can also reprise the front cover in
     // landscape when no additional room photograph is available.
     let room;
     for(const candidate of rooms.filter(r=>!used.has(r.file_url)).slice(0,5)){
       const probe=new Image();
       probe.src=candidate.file_url;
       try{await probe.decode();}catch{continue;}
       if(!valid())return;
       if(probe.naturalWidth>=1.2*probe.naturalHeight){room=candidate;break;}
     }
     const url=room?.file_url||APPROVED_DEALER_BRANDING.hero_background_url;
     ending.dataset.roomIllustration='yes';
     automatic[slot]={url,id:room?.id||null,x:layout[slot]?.x??50,y:layout[slot]?.y??50,zoom:layout[slot]?.zoom??1};
   }
 }
 if(glance){
   const slot='slot-glance-interior';
   const reserved=new Set([...used,...Object.values(automatic).map(r=>r.url),...Object.values(layout).map(r=>r.url)]);
   // The opening photograph is an editable illustration, never a project asset
   // borrowed from another account. Give the closing photograph first choice.
   if(!layout[slot]?.url && !layout[slot]?.id){
     for(const candidate of rooms.filter(r=>!reserved.has(r.file_url)).slice(0,4)){
       const probe=new Image();
       probe.src=candidate.file_url;
       try{await probe.decode();}catch{continue;}
       if(!valid())return;
       if(probe.naturalWidth<1.2*probe.naturalHeight)continue;
       automatic[slot]={url:candidate.file_url,id:candidate.id,x:layout[slot]?.x??50,y:layout[slot]?.y??50,zoom:layout[slot]?.zoom??1};
       break;
     }
   }
   const url=await drawing;
   if(!valid())return;
   if(url){
     const view=glance.querySelector('.pp-cinema-view');
     const image=document.createElement('img');
     image.alt='Isometric room layout for this design';
     image.dataset.purpose='layout_drawing';
     image.src=url;
     view.appendChild(image);
     view.parentElement.hidden=false;
     view.parentElement.removeAttribute('hidden');
   }
 }
 applyPhotos(clone,{...layout,...automatic});
 const doc=frame.contentDocument;
 if(!doc)throw Error('Review window unavailable.');
 doc.open();doc.write(captureDocumentHtml({nodeHtml:clone.outerHTML,styles,bodyClass:'proposal-export-mode'}));doc.close();
 const root=doc.querySelector('.proposal-print-portal');
 const ready=await preparePrintDocument({doc,root});
 if(!valid())return;
 if(!ready.ready)throw Error(describePrintReadinessFailure(ready));
 // Publish only the measured composition. Editor adornments are added afterwards.
 const items=new Map();
 for(const field of layer.fields||[]){
  if(!field.text||field.section==='appendix_notes')continue;
  splitCopy(field.text).forEach((before,index)=>{
   const key=normal(before);
   items.set(key,items.has(key)?null:{section:field.section,index,before,title:field.title,
    original:splitCopy(layer.original_paragraphs?.[field.section])[index]});
  });
 }
 const published=composeBrowserProposal(doc);
 const interior=proposal?.proposal_type!=='comparison' &&
   await designInterior(published,layout,automatic,rooms,photoStyle,valid);
 if(!valid())return;
 const {targets,unused}=await photoSpaces(published,layout,photoStyle);
 if(layout['slot-design-interior']&&!interior)unused.push('slot-design-interior');
 if(!valid())return;
 const snapshot={...snapshotIssuedComposition(documentType,published),styles};
 const css=doc.createElement('style');
 css.textContent='html,body{background:#ecece8!important}body.proposal-export-mode .proposal-print-portal{background:#ecece8!important;width:210mm;margin:auto}.proposal-print-portal>.pp-page,.proposal-print-cover{background:white!important;margin:0 auto 18px!important;box-shadow:0 2px 7px #16281916} [data-edit04]{cursor:pointer;outline-offset:4px} [data-edit04]:is(:hover,:focus-visible){outline:1px solid #779283;background-color:#7aa3880e}';
 doc.head.append(css);
 const passages=new Map();
 const activate=(el,item,label)=>{
   if(item.slot){
    el.dataset.dropPhoto='yes';
    el.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';});
    el.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();onSelect(item,true);});
   }else passages.set(el,item);
   el.dataset.edit04='yes';el.title=label;el.tabIndex=0;el.setAttribute('role','button');
   el.setAttribute('aria-label',label);
   el.addEventListener('click',()=>onSelect(item));
   el.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();onSelect(item);}});
 };
 let n=0;
 for(const el of published.querySelectorAll('.pp-body p')){
   const item=items.get(normal(el.textContent));
   if(item)activate(el,item,'Edit paragraph '+(++n)+' · '+item.title);
 }
 for(const img of published.querySelectorAll('img[data-photo-slot]')){
   const key=img.dataset.photoSlot;
   const rect=img.getBoundingClientRect();
   const slot=key==='cover'?img.closest('.proposal-print-cover'):img;
   if(slot)activate(slot,{slot:key,url:img.src,ratio:img.offsetWidth/img.offsetHeight||rect.width/rect.height,photo:automatic[key]||layout[key]},key==='cover'?'Edit cover photograph':'Edit photograph');
 }
 doc.addEventListener('drop',e=>e.preventDefault());
 for(const {box,page,slot,ratio} of targets){
   box.textContent='Add a photograph here';
   box.style.cssText+=';display:none;place-items:center;border:2px dashed #537465;background:#f0f5ef;color:#213428;box-sizing:border-box';
   box.dataset.optional='true';
   page.append(box);
   activate(box,{slot,ratio,empty:true},'Add photograph');
 }
 const choosing=value=>{
   for(const {box} of targets)box.style.display=value?'grid':'none';
   for(const el of published.querySelectorAll('[data-drop-photo]'))el.style.outline=value?'3px solid #659572':'';
 };
 const pages=[...published.querySelectorAll(':scope > .proposal-print-cover, :scope > .pp-page')];
 const adjust=()=>{doc.documentElement.style.zoom=String(Math.min(1,(frame.clientWidth-28)/795));};
 adjust();
 const observer=new ResizeObserver(adjust);observer.observe(frame);
 doc.defaultView.scrollTo(0,position);
 const costPage = pages.findIndex(page => [...page.querySelectorAll('.pp-body p, .pp-body li, figcaption, .pp-body td, .pp-body h2')].some(el => mentionsCost(el.textContent)));
 return {costPage,snapshot,choosing,unused,first:passages.values().next().value,dispose:()=>observer.disconnect(),pages:pages.map((node,i)=>({passage:passages.get(node.querySelector('.pp-body p[data-edit04]')),label:node.querySelector('h1,h2,.pp-header__title')?.textContent?.trim()?.slice(0,42)||(i?'Page '+(i+1):'Cover'),go:()=>node.scrollIntoView({block:'start'})})),count:n};
}