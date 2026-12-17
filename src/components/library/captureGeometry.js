/**
 * captureGeometry.js
 * ------------------
 * The canonical A4 print geometry of a report capture.
 *
 * WHY THIS EXISTS. The Technical Report is captured in an isolated, offscreen
 * document that receives the live app's stylesheets. Those stylesheets, and the
 * wrapper the live report sits in, can carry PRESENTATION scaling that only means
 * something on a screen: a CSS `zoom`, a `transform: scale()` used to fit a
 * preview, a `scale` property. Measured through getBoundingClientRect, that
 * scaling inflates every page frame (a 186 x 273 mm page reads as 219 x 321 mm)
 * and the page-fit safeguard rejects a perfectly composed report.
 *
 * The capture therefore owns its geometry:
 *   1. presentation scaling is cleared on every ANCESTOR of a page frame (the
 *      document, the body and the report root and wrappers). It is never cleared
 *      on a page frame or anything inside one, so the intentional transforms of
 *      drawings, photographs and diagrams are untouched;
 *   2. a page is judged by its LAYOUT size (offsetWidth / offsetHeight), which
 *      no ancestor transform can change, never by its transformed rectangle;
 *   3. the page-fit tolerance is unchanged, so genuinely oversized content is
 *      still rejected.
 *
 * No inverse correction factor is ever applied. Nothing here is derived from a
 * particular project. The module is pure DOM-property access: elements are read
 * through their standard properties only, so it runs against any element-like
 * object.
 */

export const CSS_PX_PER_MM = 96 / 25.4;

/** The properties through which a screen presentation scales or moves a root. */
export const PRESENTATION_PROPERTIES = Object.freeze({
  zoom: '1',
  transform: 'none',
  scale: 'none',
  translate: 'none',
  rotate: 'none',
});

/** CSS for the report root, so the first layout is already unscaled. */
export const PRESENTATION_RESET_CSS = `
  .client-report-print-root {
    zoom: 1 !important;
    transform: none !important;
    scale: none !important;
    translate: none !important;
    rotate: none !important;
  }
`;

const round2 = (value) => (Number.isFinite(value) ? Math.round(value * 100) / 100 : null);

function rectOf(element) {
  const rect = element?.getBoundingClientRect?.();
  return { width: Number(rect?.width) || 0, height: Number(rect?.height) || 0 };
}

/**
 * How much larger (or smaller) an element is RENDERED than it is LAID OUT.
 * 1 means no presentation scaling between the two.
 */
export function presentationScaleOf(element) {
  const rendered = rectOf(element);
  const layoutWidth = Number(element?.offsetWidth) || 0;
  const layoutHeight = Number(element?.offsetHeight) || 0;
  return {
    x: layoutWidth > 0 && rendered.width > 0 ? rendered.width / layoutWidth : 1,
    y: layoutHeight > 0 && rendered.height > 0 ? rendered.height / layoutHeight : 1,
  };
}

/**
 * A page frame's size in millimetres from its LAYOUT box, which presentation
 * scaling on an ancestor cannot change. The rendered rectangle travels beside it
 * for diagnostics only.
 */
export function measurePageLayoutMm(element) {
  const rendered = rectOf(element);
  const layoutWidth = Number(element?.offsetWidth) || rendered.width;
  const layoutHeight = Number(element?.offsetHeight) || rendered.height;
  return {
    widthMm: layoutWidth / CSS_PX_PER_MM,
    heightMm: layoutHeight / CSS_PX_PER_MM,
    renderedWidthMm: rendered.width / CSS_PX_PER_MM,
    renderedHeightMm: rendered.height / CSS_PX_PER_MM,
  };
}

function isScaled(style) {
  if (!style) return true; // Nothing to read: clear it rather than trust it.
  const zoom = String(style.zoom ?? '1').trim();
  const zoomed = zoom !== '' && zoom !== '1' && zoom !== 'normal' && zoom !== '100%';
  const transform = String(style.transform ?? 'none').trim();
  const scale = String(style.scale ?? 'none').trim();
  const translate = String(style.translate ?? 'none').trim();
  const rotate = String(style.rotate ?? 'none').trim();
  return zoomed
    || (transform !== '' && transform !== 'none')
    || (scale !== '' && scale !== 'none')
    || (translate !== '' && translate !== 'none')
    || (rotate !== '' && rotate !== 'none');
}

function computedStyleOf(element) {
  try {
    return element?.ownerDocument?.defaultView?.getComputedStyle?.(element) || null;
  } catch {
    return null;
  }
}

/** Every ancestor of the page frames, plus the document and body themselves. */
export function presentationTargets(scope, pageSelector) {
  const targets = new Set();
  const frames = pageSelector && scope?.querySelectorAll ? Array.from(scope.querySelectorAll(pageSelector)) : [];
  for (const frame of frames) {
    for (let node = frame.parentElement; node; node = node.parentElement) targets.add(node);
  }
  if (scope?.body) targets.add(scope.body);
  if (scope?.documentElement) targets.add(scope.documentElement);
  return Array.from(targets);
}

/**
 * Clear presentation scaling from every ancestor of the page frames, inside the
 * capture document only. Idempotent: a second call finds nothing left to clear.
 * Page frames and their contents are never touched.
 *
 * @returns {{cleared: number, ancestors: number, before: Array<{node: string, zoom: string|null, transform: string|null, scale: string|null}>}}
 */
export function normaliseCapturePresentation(scope, pageSelector) {
  const targets = presentationTargets(scope, pageSelector);
  const before = [];
  let cleared = 0;
  for (const node of targets) {
    const style = computedStyleOf(node);
    if (!isScaled(style)) continue;
    before.push({
      node: `${String(node.tagName || '').toLowerCase()}${node.className && typeof node.className === 'string' ? `.${node.className.trim().split(/\s+/)[0]}` : ''}`,
      zoom: style?.zoom ?? null,
      transform: style?.transform ?? null,
      scale: style?.scale ?? null,
    });
    for (const [property, neutral] of Object.entries(PRESENTATION_PROPERTIES)) {
      node.style?.setProperty?.(property, neutral, 'important');
    }
    cleared += 1;
  }
  return { cleared, ancestors: targets.length, before };
}

/**
 * Which sheets overran the printable area by more than the tolerance. Judged by
 * the layout size, so unintended scaling is never mistaken for content that is
 * too large, and content that really is too large is never excused.
 *
 * @param {Array<{page: number, widthMm: number, heightMm: number}>} sizes
 * @param {{widthMm: number, heightMm: number}} paper
 * @param {number} toleranceMm
 */
export function pageFitFailures(sizes, paper, toleranceMm) {
  return (sizes || [])
    .filter((size) => size.widthMm > paper.widthMm + toleranceMm || size.heightMm > paper.heightMm + toleranceMm)
    .map((size) => ({
      page: size.page,
      widthMm: round2(size.widthMm),
      heightMm: round2(size.heightMm),
      paperWidthMm: paper.widthMm,
      paperHeightMm: paper.heightMm,
      overWidthMm: round2(Math.max(0, size.widthMm - paper.widthMm)),
      overHeightMm: round2(Math.max(0, size.heightMm - paper.heightMm)),
      renderedWidthMm: round2(size.renderedWidthMm),
      renderedHeightMm: round2(size.renderedHeightMm),
    }));
}

/** The diagnostic record kept with a capture: what was cleared and what was measured. */
export function captureGeometryRecord({ normalisation, sizes = [], paper }) {
  const rendered = sizes.filter((size) => Number.isFinite(size.renderedWidthMm) && size.widthMm > 0);
  const residual = rendered.reduce((worst, size) => Math.max(worst, Math.abs(size.renderedWidthMm / size.widthMm - 1)), 0);
  return {
    paper: { widthMm: paper.widthMm, heightMm: paper.heightMm },
    presentationCleared: normalisation?.cleared ?? 0,
    presentationBefore: (normalisation?.before || []).slice(0, 8),
    residualPresentationScale: round2(residual),
    pages: sizes.slice(0, 40).map((size) => ({
      page: size.page,
      widthMm: round2(size.widthMm),
      heightMm: round2(size.heightMm),
    })),
  };
}