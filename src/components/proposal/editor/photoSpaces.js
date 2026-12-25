import {visiblePhotoCaption} from '../images/visiblePhotoCaption.js';
import {pageMeasurement} from '../export/composition/proposalPageGeometry';
import {proposalPageInventory} from '../export/composition/proposalCompositionInventory';

const subjects=['system_design_summary','spatial_resolution','dynamic_range','timbre_matching','overall_design'];

// Probe the finished sheet, including the white space and a caption line.
// Never create an additional page to accommodate an optional photograph.
export async function photoSpaces(root,layout,style){
 const doc=root.ownerDocument;
 const unused=new Set(Object.keys(layout).filter(k=>k.startsWith('slot-extra-')&&!layout[k].mode));
 const targets=[];
 for(const slot of JSON.parse(root.dataset.unplacedPhotos||'[]'))unused.add(slot);
 for(const subject of subjects){
  const slot='slot-extra-'+subject;
  if(!layout[slot] || layout[slot].mode)continue;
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
