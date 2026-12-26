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
 const photos=[...root.querySelectorAll('img[data-photo-slot]')];
 const selected=JSON.parse(root.dataset.selectedImages||'[]');
 const substitutions=new Map();
 for(const [slot,edit] of Object.entries(layout)){
  if(slot.startsWith('slot-extra-'))continue;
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
export async function prepareReview({frame,documentType,layer,projectPhotos=[],records=[],onSelect,position,valid}){
 const source=findPrintNode();
 if(!source)throw Error('The document has not opened yet. Try again.');
 const styles=captureStylesMarkup(document);
 const clone=source.cloneNode(true);
 const layout=resolvePhotoLayout(JSON.parse(layer.photo_layout||'{}'),projectPhotos);
 // Match only unassigned catalogue illustrations. Never alter drawings,
 // project photography, manual layouts or the original library records.
 const stock=records.filter(r=>r.file_url&&!r.archived);
 const rooms=stock.filter(r=>['cinema','media_room'].includes(r.category)&&!r.product_model&&
   !/spitfire|sub\s*\d|loudspeaker|evolve|detail|equipment/i.test(r.name||''))
   .sort((a,b)=>String(a.file_name||a.name).localeCompare(String(b.file_name||b.name),'en',{numeric:true}));
 const used=new Set([...clone.querySelectorAll('img')].map(i=>i.getAttribute('src')));
 const automatic={};
 for(const [role,pattern] of [['overall_design',null],['system_design_summary',null],
   ['dynamic_range',/sub\s*\d/i],['timbre_matching',/spitfire|\bq\s*\d/i]]){
   const sheet=clone.querySelector('[data-editorial-section="'+role+'"]')?.closest('.pp-page')||clone.querySelector('.pp-page--'+role);
   const img=(role==='overall_design'?clone.querySelector('.pp-closing img'):null)||clone.querySelector('[data-editorial-section="'+role+'"] figure.pp-media img') ||
      (role==='overall_design'?clone.querySelector('img[data-photo-slot][alt*="product photography"].pp-media--closing-feature, .pp-media--closing-feature img'):null) ||
      sheet?.querySelector('figure.pp-media img');
   if(!img||Object.hasOwn(automatic,img.dataset.photoSlot))continue;
   const slot=img.dataset.photoSlot;
   if(layout[slot]||img.dataset.purpose==='layout_drawing'||img.dataset.presentation==='detail')continue;
   const original=projectPhotos.find(a=>a.file_url===img.getAttribute('src'));
   if(original?.section_target||original?.comparison_group||original?.image_purpose==='whole_room')continue;
   const subject=r=>[r.product_model,r.name].join(' ');
   const catalogue=stock.find(r=>r.id===original?.artcoustic_library_id||r.file_url===img.getAttribute('src'));
   if(!catalogue && img.dataset.stock!=='yes' && !original?.artcoustic_library_id)continue;
   if(!pattern && (rooms.includes(catalogue)||/illustrative installation/i.test(img.alt)))continue;
   if(pattern&&catalogue&&pattern.test(subject(catalogue)))continue;
   const text=sheet?.textContent||'';
   const normalise=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
   const match=pattern?stock.find(r=>r.category==='product'&&pattern.test(subject(r))&&
      !used.has(r.file_url)&&normalise(r.product_model||r.name).length>=3&&
      normalise(text).includes(normalise(r.product_model||r.name).replace(/^spitfire/,''))):
      rooms.find(r=>!used.has(r.file_url));
   if(!match)continue;
   const key=slot||'illustration-'+role;
   img.dataset.photoSlot=key;
   used.add(match.file_url);
   automatic[key]={url:match.file_url,id:match.id,x:50,y:50,zoom:1};
 }
 applyPhotos(clone,{...automatic,...layout});
 for(const img of clone.querySelectorAll('[data-photo-slot^="illustration-"]'))img.removeAttribute('data-photo-slot');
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
 const {targets,unused}=await photoSpaces(published,layout,photoStyle);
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
   if(slot)activate(slot,{slot:key,url:img.src,ratio:img.offsetWidth/img.offsetHeight||rect.width/rect.height,photo:layout[key]},key==='cover'?'Edit cover photograph':'Edit photograph');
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