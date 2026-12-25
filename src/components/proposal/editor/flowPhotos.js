import { visiblePhotoCaption } from '../images/visiblePhotoCaption.js';
import { FLOW_IMAGE_SECTION_TYPES } from '../images/proposalImageFlow.js';

export const frameRatio = mode => mode === 'full' ? 2.2 : 1.05;
export const extraSlot = key => /^slot-(extra|flow)-/.test(key);

// Mark paragraph boundaries before measuring. Translations clone these same anchors.
// Never attach a placement to a sheet number, mutable copy or a screen coordinate.
export function indexPhotoAnchors(root) {
  const anchors = new Map(), counts = new Map();
  for (const p of root.querySelectorAll('[data-editorial-block="copy"] > p')) {
    const section = p.closest('[data-editorial-section]')?.dataset.editorialSection;
    if (!FLOW_IMAGE_SECTION_TYPES.includes(section) || !p.textContent.trim() ||
        p.closest('table,figure,.pp-page--highlights,.pp-comparison,.pp-seating')) continue;
    const index = counts.get(section) || 0;
    counts.set(section,index+1);
    const anchor = section + '-' + index;
    p.dataset.photoAnchor = anchor;
    anchors.set(anchor,p);
  }
  return anchors;
}

function detachFigure(img) {
  const figure = img.closest('figure');
  if (!figure) throw Error('The original photograph cannot be moved.');
  const row = figure.closest('.pp-media-row');
  const group = figure.closest('.pp-closing,.pp-image-flow,.pp-gallery__support');
  const page = figure.closest('.pp-page--images');
  const composition=figure.closest('.pp-composition');
  figure.remove();
  if (row && !row.querySelector('figure')) row.replaceWith(...row.querySelector('.pp-media-row__copy').childNodes);
  if (group && !group.querySelector('figure') && !group.textContent.trim()) group.remove();
  if(composition && !composition.querySelector('img, .pp-body, table, header') && !composition.textContent.trim())composition.remove();
  if (page && !page.querySelector('img, .pp-body, table')) page.remove();
}

function insert(root,p,slot,edit,img) {
  const doc=root.ownerDocument;
  const figure=doc.createElement('figure'), frame=doc.createElement('div');
  const mode=edit.mode, full=mode==='full';
  // A float allows the very next line below the photograph to use the entire measure.
  const body=p.parentElement;
  body.style.cssText+=';display:flow-root!important;max-width:none!important;width:100%!important';
  figure.dataset.flowPhoto=mode;
  figure.style.cssText='clear:both;display:block;break-inside:avoid;box-sizing:border-box;'+
    (full?'width:100%;margin:3mm 0 8mm;':'width:47%;float:'+mode+';margin:'+(mode==='left'?'1mm 6% 6mm 0':'1mm 0 6mm 6%'));
  frame.dataset.cropFrame=slot;
  frame.style.cssText='display:block;position:relative;overflow:hidden;width:100%;aspect-ratio:'+frameRatio(mode);
  const picture=doc.createElement('img');
  picture.dataset.photoSlot=slot;
  picture.dataset.zoom=String(edit.zoom);
  picture.dataset.crops='yes';
  picture.src=edit.url||img?.getAttribute('src')||'';
  const caption=edit.url ? visiblePhotoCaption(edit.source==='project'?edit.caption:'Artcoustic imagery (illustrative)') :
    img?.closest('figure')?.querySelector('figcaption')?.textContent;
  picture.alt=caption||'Project photograph';
  picture.style.cssText='display:block!important;width:100%!important;height:100%!important;max-height:none!important;max-width:none!important;margin:0!important;object-fit:cover!important;object-position:'+edit.x+'% '+edit.y+'% !important;transform-origin:'+edit.x+'% '+edit.y+'%;transform:scale('+edit.zoom+')';
  frame.append(picture);
  figure.append(frame);
  if (caption) {
    const label=doc.createElement('figcaption');
    label.style.cssText='font-size:9pt;line-height:1.3;margin-top:2mm';
    label.textContent=caption;
    figure.append(label);
  }
  if (img) detachFigure(img);
  p.before(figure);
  p.dataset.occupiedBy=slot;
}

// Leave the legacy cover and fixed crops in place. Move the original instead of
// duplicating it and keep the selected-image check for all unaffected sources.
export function placePhotos(root,layout) {
  const anchors=indexPhotoAnchors(root);
  const photos=new Map(), counts=new Map();
  for (const img of root.querySelectorAll('img[data-photo-slot]')) {
    const base=img.dataset.photoSlot, n=counts.get(base)||0;
    counts.set(base,n+1);
    if(n) img.dataset.photoSlot=base+'-copy-'+n;
    photos.set(img.dataset.photoSlot,img);
    const section=img.closest('[data-editorial-section]')?.dataset.editorialSection;
    if(base!=='cover') img.dataset.homeAnchor=(section && anchors.has(section+'-0')?section+'-0':anchors.keys().next().value)||'';
  }
  const unused=[], superseded=new Set(), required=[];
  for (const [slot,edit] of Object.entries(layout)) {
    if (!edit.mode && !edit.removed) continue;
    const img=photos.get(slot), p=anchors.get(edit.anchor);
    if ((!img && !extraSlot(slot)) || (!edit.removed && (!p || p.dataset.occupiedBy || (!edit.url&&!img)))) {
      unused.push(slot);
      continue;
    }
    if(img) superseded.add(img.getAttribute('src'));
    if(edit.removed) { if(img) detachFigure(img); continue; }
    insert(root,p,slot,edit,img);
    required.push(edit.url||img.getAttribute('src'));
  }
  const selected=JSON.parse(root.dataset.selectedImages||'[]');
  root.dataset.selectedImages=JSON.stringify([...selected.filter(url=>!superseded.has(url)),...required]);
  root.dataset.unplacedPhotos=JSON.stringify(unused);
  return unused;
}

export function photoTargets(root) {
  const targets=[];
  const seen=new Set();
  for (const p of root.querySelectorAll('p[data-photo-anchor]')) {
    const anchor=p.dataset.photoAnchor;
    if(seen.has(anchor)||p.dataset.occupiedBy||p.closest('.pp-page--highlights,.pp-media-row'))continue;
    seen.add(anchor);
    targets.push({p,anchor});
  }
  return targets;
}
