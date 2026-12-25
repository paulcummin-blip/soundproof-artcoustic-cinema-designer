import {reportFontCSS} from '@/components/library/reportCaptureFont';
import {placePhotos,photoTargets} from './flowPhotos';
import { mentionsCost } from '../proposalVoice.js';
import { resolvePhotoLayout } from '@/components/library/gallery/privateImage';
import {visiblePhotoCaption} from '../images/visiblePhotoCaption.js';
import {photoSpaces} from './photoSpaces';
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
 placePhotos(root,layout);
 const photos=[...root.querySelectorAll('img[data-photo-slot]')];
 const selected=JSON.parse(root.dataset.selectedImages||'[]');
 const substitutions=new Map();
 for(const [slot,edit] of Object.entries(layout)){
  if(edit.mode||edit.removed||slot.startsWith('slot-extra-'))continue;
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
  img.dataset.zoom=String(edit.zoom);
 }
 root.dataset.selectedImages=JSON.stringify(selected.map(url=>substitutions.get(url)||url));
}
export async function prepareReview({frame,documentType,layer,projectPhotos=[],onSelect,position,valid}){
 const source=findPrintNode();
 if(!source)throw Error('The document has not opened yet. Try again.');
 const styles=captureStylesMarkup(document).replace(/@import[^;]*fonts\.googleapis\.com[^;]*Didact[^;]*;/gi,'')+'\n'+reportFontCSS;
 const clone=source.cloneNode(true);
 const layout=resolvePhotoLayout(JSON.parse(layer.photo_layout||'{}'),projectPhotos);
 applyPhotos(clone,layout);
 const doc=frame.contentDocument;
 if(!doc)throw Error('Review window unavailable.');
 doc.open();doc.write(captureDocumentHtml({nodeHtml:clone.outerHTML,styles,bodyClass:'proposal-export-mode'}));doc.close();
 const root=doc.querySelector('.proposal-print-portal');
 if(doc.fonts?.ready)await doc.fonts.ready;
 if(doc.fonts?.load)await doc.fonts.load('16px "Didact Gothic"');
 if(!valid())return;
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
 // The partitioner may have cloned images into new sheets. Wait for those
 // nodes to decode before reading line boxes and freezing the export.
 await Promise.all([...published.querySelectorAll('img')].map(img=>img.decode()));
 if(!valid())return;
 const {unused}=await photoSpaces(published,layout,photoStyle);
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
   const slot=key==='cover'?img.closest('.proposal-print-cover'):img.closest('[data-crop-frame]')||img;
   if(slot)activate(slot,{slot:key,anchor:layout[key]?.anchor||img.dataset.homeAnchor||published.querySelector('p[data-photo-anchor]')?.dataset.photoAnchor,url:img.src,ratio:img.offsetWidth/img.offsetHeight||rect.width/rect.height,photo:layout[key]},key==='cover'?'Edit cover photograph':'Edit photograph');
 }
 doc.addEventListener('drop',e=>e.preventDefault());
 const targets=photoTargets(published);
 // Dragging an image that is already on the page moves its existing slot.
 // Dropping on a photograph instead remains an explicit replacement.
 const placed=new Map();
 for(const img of published.querySelectorAll('img[data-photo-slot]')){
   const slot=img.dataset.photoSlot;
   if(slot!=='cover'&&!placed.has(img.src))placed.set(img.src,slot);
 }
 let selectedAsset=null;
 let active=false;
 for(const {p,anchor} of targets){
   const label=p.getAttribute('aria-label'),oldTitle=p.title;
   const place=e=>{
    if(!active)return;
    e.preventDefault();e.stopImmediatePropagation();
    const existing=selectedAsset?.file_url && placed.get(new URL(selectedAsset.file_url,doc.baseURI).href);
    onSelect({slot:existing||'slot-flow-'+crypto.randomUUID(),anchor,empty:true,existing:existing?layout[existing]:null},e.type==='drop');
   };
   p.addEventListener('dragover',e=>{if(active){e.preventDefault();e.dataTransfer.dropEffect='copy';p.style.backgroundColor='#cfe4d6'}});
   p.addEventListener('dragleave',()=>p.style.removeProperty('background-color'));
   p.addEventListener('drop',place,true);
   p.addEventListener('click',place,true);
   p.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key))place(e)},true);
   p.togglePlacement=value=>{
     if(value){
       p.setAttribute('role','button');p.tabIndex=0;
       p.title='Place image before this paragraph';
       p.setAttribute('aria-label','Place image · '+p.textContent.slice(0,52));
       p.style.outline='2px dashed #537465';p.style.outlineOffset='3px';
     }else{
       p.title=oldTitle;
       if(label)p.setAttribute('aria-label',label);
       else for(const k of ['aria-label','role','tabindex'])p.removeAttribute(k);
       for(const k of ['outline','outline-offset','background-color'])p.style.removeProperty(k);
     }
   };
 }
 const choosing=value=>{
   active=!!value;
   selectedAsset=value;
   for(const {p} of targets)p.togglePlacement(active);
   for(const el of published.querySelectorAll('[data-drop-photo]'))el.style.outline=value&&!value.moving?'3px solid #659572':'';
 };
 const pages=[...published.querySelectorAll(':scope > .proposal-print-cover, :scope > .pp-page')];
 // Scale the composed paper as a whole. CSS zoom can rewrap a line at a
 // different sidebar width, even after the PDF snapshot has been taken.
 const adjust=()=>{
   const factor=Math.max(.1,Math.min(1,(frame.clientWidth-28)/795));
   published.style.transformOrigin='top left';
   published.style.transform='scale('+factor+')';
   published.style.marginBottom=-(1-factor)*published.offsetHeight+'px';
   doc.documentElement.style.overflowX='hidden';
 };
 adjust();
 const observer=new ResizeObserver(adjust);observer.observe(frame);
 doc.defaultView.scrollTo(0,position);
 const costPage = pages.findIndex(page => [...page.querySelectorAll('.pp-body p, .pp-body li, figcaption, .pp-body td, .pp-body h2')].some(el => mentionsCost(el.textContent)));
 return {costPage,snapshot,choosing,unused,removed:Object.entries(layout).filter(([,e])=>e?.removed),first:passages.values().next().value,dispose:()=>observer.disconnect(),pages:pages.map((node,i)=>({passage:passages.get(node.querySelector('.pp-body p[data-edit04]')),label:node.querySelector('h1,h2,.pp-header__title')?.textContent?.trim()?.slice(0,42)||(i?'Page '+(i+1):'Cover'),go:()=>node.scrollIntoView({block:'start'})})),count:n};
}