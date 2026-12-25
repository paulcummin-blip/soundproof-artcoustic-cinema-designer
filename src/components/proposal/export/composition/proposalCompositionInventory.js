import { imageRoleRecord, imageRoleOf } from '@/components/proposal/export/composition/proposalImageRoleAuthority';

/** The editorial sections a composed page carries, in document order. */
function pageSections(page) {
  return [...page.querySelectorAll('[data-editorial-section]')]
    .map((node) => node.dataset.editorialSection)
    .filter((value, position, list) => value && list.indexOf(value) === position);
}

/** Read-only content and page-boundary evidence shared by print and capture. */
export function proposalContentSignature(root) {
  const clone = root.cloneNode(true);
  clone.querySelectorAll('style,thead,colgroup').forEach((node) => node.remove());
  return JSON.stringify({
    text: clone.textContent.replace(/\s+/g, ' ').trim(),
    images: [...clone.querySelectorAll('img')].map((image) => image.getAttribute('src')),
    rows: [...clone.querySelectorAll('tbody tr')].map((row) => row.textContent),
  });
}
// Fingerprint page-relative line boxes and photo frames before any editing UI.
// Browser scroll offsets, zoom and editor-only controls are not part of the PDF.
export function pageLayout(page) {
  const doc=page.ownerDocument;
  if(!doc?.createRange || !page.getBoundingClientRect)return null;
  const origin=page.getBoundingClientRect(), rects=[], crops=[];
  const add=r=>rects.push([r.left-origin.left,r.top-origin.top,r.width,r.height]);
  for(const node of page.querySelectorAll('img, [data-crop-frame], h1, h2, h3, p, li, td, th, figcaption')){
    if(node.matches('img,[data-crop-frame]')) {
      add(node.getBoundingClientRect());
      if(node.matches('img')) {
        const css=doc.defaultView.getComputedStyle(node);
        crops.push([node.dataset.photoSlot||'',css.objectFit,css.objectPosition,node.dataset.zoom||'1']);
      }
    } else {
      const range=doc.createRange();
      range.selectNodeContents(node);
      for(const rect of range.getClientRects())add(rect);
    }
  }
  return {rects,crops};
}
export function samePageLayout(a,b) {
  if(!a)return true; // Older snapshots only contain text, rows and URLs.
  return !!b && a.rects.length===b.rects.length && JSON.stringify(a.crops)===JSON.stringify(b.crops)
    && a.rects.every((r,i)=>r.every((v,j)=>Math.abs(v-b.rects[i][j])<0.25));
}

export function proposalPageInventory(root, measure) {
  return [...root.children].filter((page) => page.matches('.proposal-print-cover,.pp-page')).map((page, index) => ({
    page: index + 1,
    kind: page.className,
    ...(root.querySelector('[data-flow-photo]') ? {layout:pageLayout(page)} : {}),
    first: page.firstElementChild?.textContent?.trim().slice(0, 160) || '',
    last: page.lastElementChild?.textContent?.trim().slice(-160) || '',
    text: page.textContent.replace(/\s+/g, ' ').trim(),
    images: [...page.querySelectorAll('img')].map((image) => image.getAttribute('src')),
    rows: [...page.querySelectorAll('tbody tr')].map((row) => row.textContent),
    // The Library role each photograph on this sheet was composed under, with the
    // geometry the composition gave it, plus the editorial sections and image
    // roles the sheet carries. Read-only image-trace evidence for the export.
    imageRoles: [...page.querySelectorAll('img')].map((image) => imageRoleRecord(image, index + 1)),
    roles: [...page.querySelectorAll('.pp-media')].map((frame) => imageRoleOf(frame) || 'unstated'),
    sections: pageSections(page),
    ...(page.matches('.pp-page') && measure ? measure(page) : {}),
    size: '210 × 297 mm',
  }));
}
export function sameProposalBoundaries(expected, actual) {
  const identity = (pages) => pages.map(({ text, images, rows }) => ({ text, images, rows }));
  return JSON.stringify(identity(expected)) === JSON.stringify(identity(actual))
    && expected.every((page,i)=>samePageLayout(page.layout,actual[i]?.layout));
}
export function assertSelectedImages(root) {
  const selected = JSON.parse(root.dataset.selectedImages || '[]');
  const printed = new Set([...root.querySelectorAll('img')].map((image) => image.getAttribute('src')));
  const missing = selected.filter((url) => !printed.has(url));
  if (missing.length) throw new Error(`${missing.length} selected photograph(s) are missing from the proposal. Export stopped rather than omitting them.`);
}