import {visiblePhotoCaption} from '../images/visiblePhotoCaption.js';
import {pageMeasurement} from '../export/composition/proposalPageGeometry';
import {proposalPageInventory} from '../export/composition/proposalCompositionInventory';

// Compose the design continuation after the main compositor has measured the
// text. This can only use an existing page. A user placement always wins.
export async function designInterior(root,layout,automatic,rooms,photoStyle,valid){
 const doc=root.ownerDocument, slot='slot-design-interior';
 const pages=[...root.querySelectorAll('.pp-page')].filter(page=>
   page.querySelector('[data-editorial-section="system_design_summary"]')||page.matches('.pp-page--system_design_summary'));
 const page=pages[pages.length-1], chosen=layout[slot];
 if(!page||pages.length<2||layout['slot-extra-system_design_summary']||page.querySelector('img,figure,table'))return false;
 const blocks=[...page.querySelectorAll('.pp-body')].filter(b=>b.querySelector('h2,h3')&&b.querySelector('p'));
 if(blocks.length!==2||blocks[0].parentNode!==blocks[1].parentNode)return false;
 const first=blocks[0], last=blocks[1];
 const reserve=pageMeasurement(page);
 if(!reserve.fits||reserve.availableMm-reserve.usedMm<84)return false;
 const used=new Set([...root.querySelectorAll('img')].map(img=>img.getAttribute('src')));
 for(const entry of [...Object.values(layout),...Object.values(automatic)])if(entry?.url)used.add(entry.url);
 const candidates=chosen?.url?[chosen]:rooms.filter(r=>r.id&&!used.has(r.file_url)).slice(0,5)
   .map(r=>({url:r.file_url,id:r.id,x:50,y:50,zoom:1}));
 for(const photo of candidates){
   const img=doc.createElement('img');
   img.src=photo.url;
   try{await img.decode();}catch{continue;}
   if(!valid())return false;
   if(!chosen && img.naturalWidth<1.25*img.naturalHeight)continue;
   const figure=doc.createElement('figure');
   figure.style.cssText='margin:10mm 0 9mm;width:100%;display:flow-root;break-inside:avoid';
   img.dataset.photoSlot=slot;
   img.dataset.zoom=String(photo.zoom);
   img.alt=photo.source==='project'?photo.caption||'Project photograph':'Artcoustic imagery (illustrative)';
   img.style.cssText='display:block;width:100%!important;max-height:none!important';
   Object.assign(img.style,photoStyle(photo));
   img.style.setProperty('object-fit','cover','important');
   const crop=doc.createElement('div');
   crop.style.overflow='hidden';crop.append(img);figure.append(crop);
   const caption=visiblePhotoCaption(photo.source==='project'?photo.caption:img.alt);
   if(caption){
     const label=doc.createElement('figcaption');
     label.textContent=caption;
     label.style.cssText='text-align:right;font-size:9pt;margin-top:2mm;line-height:1.25;color:#625143';
     figure.append(label);
   }
   first.after(figure);
   const available=Math.floor(reserve.availableMm-reserve.usedMm-30);
   for(let h=Math.min(123,available);h>=54;h-=4){
     img.style.setProperty('height',h+'mm','important');
     if(!pageMeasurement(page).fits)continue;
     if(!chosen)automatic[slot]=photo;
     return true;
   }
   figure.remove();
   return false;
 }
 return false;
}

const subjects=['system_design_summary','spatial_resolution','dynamic_range','timbre_matching','overall_design'];

// Probe the finished sheet, including the white space and a caption line.
// Never create an additional page to accommodate an optional photograph.
export async function photoSpaces(root,layout,style){
 const doc=root.ownerDocument;
 const unused=new Set(Object.keys(layout).filter(k=>k.startsWith('slot-extra-')));
 const targets=[];
 for(const subject of subjects){
  const slot='slot-extra-'+subject;
  const nodes=root.querySelectorAll('[data-editorial-section="'+subject+'"]');
  const page=nodes[nodes.length-1]?.closest('.pp-page');
  if(!page||page.querySelector('img,table,figure')||page.matches('.pp-page--highlights'))continue;
  const box=doc.createElement('div');
  box.style.cssText='margin:12mm auto 9mm;width:94%;height:84mm;display:flow-root;break-inside:avoid';
  page.append(box);
  if(!pageMeasurement(page).fits){box.remove();continue;}
  const edit=layout[slot];
  if(!edit){
   box.remove();
   targets.push({page,box,slot,ratio:boxRatio(page)});
   continue;
  }
  const img=doc.createElement('img');
  img.dataset.photoSlot=slot;
  img.dataset.zoom=String(edit.zoom);
  img.alt=edit.source==='project'?edit.caption||'Project photograph':'Artcoustic imagery (illustrative)';
  img.style.cssText='display:block;width:100%!important;height:76mm!important;max-height:none!important';
  Object.assign(img.style,style(edit));
  box.append(img);
  const caption=visiblePhotoCaption(edit.source==='project'?edit.caption:img.alt);
  if(caption){
   const label=doc.createElement('div');
   label.textContent=caption;
   label.style.cssText='font-size:9pt;margin-top:2mm;line-height:1.25';
   box.append(label);
  }
  img.src=edit.url;
  try{await img.decode();}catch{box.remove();continue;}
  if(!pageMeasurement(page).fits){box.remove();continue;}
  unused.delete(slot);
 }
 const inventory=proposalPageInventory(root,pageMeasurement);
 root.dataset.compositionInventory=JSON.stringify(inventory);
 doc.defaultView.__PROPOSAL_PAGE_INVENTORY__=inventory;
 return {targets,unused:[...unused]};
}
function boxRatio(page){
 const css=page.ownerDocument.defaultView.getComputedStyle(page);
 return (page.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight))*.94/(76*96/25.4);
}
