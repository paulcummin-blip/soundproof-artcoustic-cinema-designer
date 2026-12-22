import { reportFontCSS } from './reportCaptureFont.js';

// Only called on disposable Technical Report documents. A percent-width
// appendix must use the same containing block as the fixed-width front pages,
// even when a nested WebKit frame reports a different viewport.
export function setReportPaper(doc, widthMm) {
  for (const node of [doc.documentElement, doc.body]) {
    node.style.setProperty('width', widthMm + 'mm', 'important');
    node.style.setProperty('max-width', 'none', 'important');
    node.style.setProperty('box-sizing', 'border-box', 'important');
    node.style.setProperty('text-size-adjust', 'none', 'important');
    node.style.setProperty('-webkit-text-size-adjust', 'none', 'important');
  }
}

const geometry = ['x','y','cx','cy','r','rx','ry','width','height','font-size','stroke-width'];

// WebKit reports zoom-dependent computed lengths for SVG user units.
// html2canvas writes these back as inline CSS, overriding the real drawing.
// Remember deliberate inline overrides before cloning. Do not touch transforms,
// viewBox, paths, percentages, or an SVG's own layout dimensions.
export function preserveReportDrawingStyles(doc) {
  const authored = [];
  for (const node of doc.querySelectorAll('svg [style]')) {
    const saved = geometry.filter(key => node.hasAttribute(key) && node.style.getPropertyValue(key));
    if (!saved.length) continue;
    node.setAttribute('data-report-geometry', String(authored.length));
    authored.push(new Map(saved.map(key => [key, [node.style.getPropertyValue(key), node.style.getPropertyPriority(key)]])));
  }
  return authored;
}

export function restoreReportDrawingStyles(node, authored) {
  const saved = authored[node.getAttribute('data-report-geometry')];
  for (const key of geometry) {
    const value = node.getAttribute(key);
    if (!value || !/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px)?$/i.test(value)) continue;
    // Logical sizes copied by WebKit can take precedence over width/height.
    if (key === 'width') node.style.removeProperty('inline-size');
    if (key === 'height') node.style.removeProperty('block-size');
    if (saved?.has(key)) node.style.setProperty(key, ...saved.get(key));
    else node.style.removeProperty(key);
  }
}

export function checkReportFrame(page, source = page) {
  const box = page.getBoundingClientRect();
  // Allow subpixel rounding of an integral offset, never a scaled raster.
  if (!(box.width > 0 && box.height > 0) ||
      Math.abs(box.width - source.offsetWidth) > 1.5 ||
      Math.abs(box.height - source.offsetHeight) > 1.5) {
    throw new Error('The report drawing scale changed during capture. Reset browser zoom to 100% and retry PDF creation.');
  }
}

// html2canvas draws an image into its entire layout rectangle, irrespective of
// object-fit. Give it a rectangle calculated with one scale for both axes.
// The flex frame centres the remaining white space.
export function fitReportPlans(doc) {
  for (const image of doc.querySelectorAll('.standard-drawing-page__content > img.standard-drawing-page__image')) {
    const { naturalWidth, naturalHeight } = image;
    const { width, height } = image.parentElement.getBoundingClientRect();
    if (!(width > 0 && height > 0 && naturalWidth > 0 && naturalHeight > 0)) continue;
    const scale = Math.min(width / naturalWidth, height / naturalHeight);
    image.style.setProperty('width', naturalWidth * scale + 'px', 'important');
    image.style.setProperty('height', naturalHeight * scale + 'px', 'important');
  }
}

export function prepareReportClone(doc, widthMm, authored) {
  setReportPaper(doc, widthMm);
  fitReportPlans(doc);
  for (const node of doc.querySelectorAll('svg :is(rect,circle,ellipse,image,use,text,tspan,line,path,polygon,polyline,g)')) {
    restoreReportDrawingStyles(node, authored);
  }
  // SVG images are decoded independently of the HTML document's web fonts.
  for (const svg of doc.querySelectorAll('svg')) {
    if (svg.ownerSVGElement || !svg.querySelector('text')) continue;
    const face = doc.createElementNS(svg.namespaceURI, 'style');
    face.textContent = reportFontCSS;
    svg.prepend(face);
  }
}

