/**
 * elevationArtworkPlan.js
 * -----------------------
 * REPORT-09B. Reads one rendered elevation drawing and decides how its original
 * artwork can be published as independent PDF images without changing anything the
 * drawing says.
 *
 * GEOMETRY. Nothing is calculated from room or cabinet dimensions. Every corner
 * comes from the browser's own transform for the artwork that was actually drawn
 * (`getScreenCTM`), so nested viewBoxes, aspect rules, rotation, mirroring and
 * page fitting are already included, and a future refinement of the drawing is
 * followed automatically. The result is cross-checked against the element's own
 * rendered bounds; a disagreement is refused.
 *
 * STACKING. The issued sheet is painted in three parts: the base drawing, the
 * artwork, then the foreground. Foreground is every element the drawing paints
 * AFTER an artwork and over it (the screen surface and frame, a label), plus
 * anything painted over those. An artwork whose place in that order cannot be
 * reproduced exactly is refused and stays in the base drawing.
 *
 * Read-only: nothing here changes the drawing.
 */

import { readArtworkFilter } from './artworkFilterPixels.js';

/** Change whenever published output for the same drawing would change. */
export const ARTWORK_PUBLICATION_VERSION = 1;

const NON_PAINTING = new Set(['defs', 'style', 'title', 'desc', 'metadata', 'clipPath', 'filter', 'mask', 'symbol', 'marker', 'linearGradient', 'radialGradient', 'pattern']);
const MATCH_TOLERANCE_PX = 1;
/** Antialiasing and stroke edges reach slightly beyond a measured box. */
const EDGE_PX = 1;

class Refusal extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}

const point = (matrix, x, y) => [matrix.a * x + matrix.c * y + matrix.e, matrix.b * x + matrix.d * y + matrix.f];
const corners = (matrix, r) => [
  point(matrix, r.x, r.y), point(matrix, r.x + r.width, r.y),
  point(matrix, r.x + r.width, r.y + r.height), point(matrix, r.x, r.y + r.height),
];
const bounds = (points) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
};
const intersects = (a, b) => a.left < b.right + EDGE_PX && b.left < a.right + EDGE_PX
  && a.top < b.bottom + EDGE_PX && b.top < a.bottom + EDGE_PX;

function boxAttributes(element) {
  const read = (name) => {
    const raw = element.getAttribute(name);
    if (raw === null && (name === 'x' || name === 'y')) return 0;
    const value = Number(raw);
    if (raw === null || raw === '' || !Number.isFinite(value)) throw new Refusal('missing_dimensions');
    return value;
  };
  return { x: read('x'), y: read('y'), width: read('width'), height: read('height') };
}

const reference = (value) => {
  const match = /url\(\s*["']?[^"')]*#([^"')]+)["']?\s*\)/.exec(String(value || ''));
  return match ? match[1] : null;
};
const active = (value) => Boolean(value) && value !== 'none';

function definition(root, name, id) {
  return Array.from(root.querySelectorAll(name)).find((node) => node.getAttribute('id') === id) || null;
}

/** An element that composites its children as one picture cannot be split. */
function isolates(style) {
  const opacity = Number(style.getPropertyValue('opacity') || 1);
  return opacity < 1 || active(style.getPropertyValue('mask')) || active(style.getPropertyValue('mask-image'))
    || !['', 'normal'].includes(style.getPropertyValue('mix-blend-mode') || '');
}

/** The rectangle the image paints, under its own aspect rule. */
export function fittedImageRect(box, natural, aspect) {
  const [align, fit = 'meet'] = String(aspect || 'xMidYMid meet').trim().split(/\s+/);
  if (align === 'none') return box;
  const match = /^x(Min|Mid|Max)Y(Min|Mid|Max)$/.exec(align);
  if (!match) throw new Refusal('unsupported_aspect');
  const scales = [box.width / natural.width, box.height / natural.height];
  const scale = fit === 'slice' ? Math.max(...scales) : Math.min(...scales);
  const share = { Min: 0, Mid: 0.5, Max: 1 };
  const width = natural.width * scale;
  const height = natural.height * scale;
  return {
    x: box.x + (box.width - width) * share[match[1]],
    y: box.y + (box.height - height) * share[match[2]],
    width,
    height,
  };
}

/** Everything about one artwork that does not need its pixels. Throws a Refusal. */
function describeArtwork(image, root, readStyle) {
  const href = image.getAttribute('href') || image.getAttribute('xlink:href');
  if (!href?.startsWith('data:image/')) throw new Refusal('source_unavailable');
  const filters = [];
  const clips = [];
  for (let node = image; node && node !== root; node = node.parentNode) {
    const style = readStyle(node);
    if (isolates(style)) throw new Refusal('group_opacity');
    const filter = node.getAttribute('filter') || style.getPropertyValue('filter');
    if (active(filter)) {
      const operations = readArtworkFilter(definition(root, 'filter', reference(filter)));
      if (!operations) throw new Refusal('unsupported_filter');
      filters.push(...operations);
    }
    const clip = node.getAttribute('clip-path') || style.getPropertyValue('clip-path');
    if (active(clip)) {
      const path = definition(root, 'clipPath', reference(clip));
      const shape = path?.children?.length === 1 ? path.children[0] : null;
      if (shape?.localName !== 'rect' || shape.getAttribute('transform') || path.getAttribute('transform')
        || path.getAttribute('clipPathUnits') === 'objectBoundingBox' || Number(shape.getAttribute('rx')) > 0) {
        throw new Refusal('unsupported_clip');
      }
      clips.push(corners(node.getScreenCTM(), boxAttributes(shape)));
    }
    if (node.localName === 'svg' && style.getPropertyValue('overflow') !== 'visible') {
      clips.push(corners(node.parentNode.getScreenCTM(), boxAttributes(node)));
    }
  }
  return {
    href, filters, clips,
    box: boxAttributes(image),
    aspect: image.getAttribute('preserveAspectRatio'),
    matrix: image.getScreenCTM(),
    rendered: image.getBoundingClientRect(),
  };
}

/** The drawing's painted units in paint order: each is one leaf or one inseparable group. */
function paintedUnits(root, artwork, readStyle) {
  const units = [];
  const visit = (parent) => {
    for (const node of Array.from(parent.children)) {
      if (NON_PAINTING.has(node.localName)) continue;
      if (artwork.has(node)) { units.push({ node, art: artwork.get(node) }); continue; }
      const holdsArtwork = Array.from(artwork.keys()).some((image) => node.contains(image));
      const group = node.localName === 'g' || node.localName === 'a';
      if (holdsArtwork) { visit(node); continue; }
      const style = group ? readStyle(node) : null;
      const whole = !group || isolates(style) || active(style.getPropertyValue('filter'));
      if (whole) units.push({ node, box: node.getBoundingClientRect() });
      else visit(node);
    }
  };
  visit(root);
  return units;
}

/** Which units must be painted after the artwork. Returns { refused } or { foreground }. */
function paintOrder(units) {
  const painted = [];
  const foreground = [];
  const background = [];
  for (const unit of units) {
    if (unit.art) {
      if (foreground.some((other) => intersects(other.box, unit.art.visible))) return { refused: unit.node };
      painted.push(unit.art.visible);
    } else if (painted.some((box) => intersects(box, unit.box)) || foreground.some((other) => intersects(other.box, unit.box))) {
      foreground.push(unit);
    } else {
      background.push(unit);
    }
  }
  return { foreground, background };
}

/** A filter group is reproducible only when artwork is all it holds. */
function filterHoldsOnly(image, root, readStyle) {
  for (let node = image.parentNode; node && node !== root; node = node.parentNode) {
    if (!active(node.getAttribute('filter') || readStyle(node).getPropertyValue('filter'))) continue;
    const painting = Array.from(node.querySelectorAll('*'))
      .filter((child) => !['g', 'svg'].includes(child.localName) && !child.closest('defs'));
    if (painting.length !== 1 || painting[0] !== image) return false;
  }
  return true;
}

/**
 * Plan one drawing.
 *
 * @param {SVGSVGElement} root the outer drawing, in the capture document
 * @param {Function} readStyle computed style reader of that document
 * @param {Function} loadArtwork async (href, filters) → { key, dataUrl, width, height }
 * @returns {Promise<{placements:Array, foreground:Array, removed:Array, refusals:string[]}>}
 *   placements hold px coordinates relative to the drawing's own box.
 */
export async function planElevationArtwork(root, readStyle, loadArtwork) {
  const refusals = [];
  const artwork = new Map();
  const frame = root.getBoundingClientRect();
  const local = (points) => points.map(([x, y]) => [x - frame.left, y - frame.top]);

  for (const image of Array.from(root.querySelectorAll('image'))) {
    try {
      const source = describeArtwork(image, root, readStyle);
      if (!filterHoldsOnly(image, root, readStyle)) throw new Refusal('unsupported_filter');
      let resource;
      try { resource = await loadArtwork(source.href, source.filters); } catch (error) {
        if (error?.name === 'AbortError') throw error;
        throw new Refusal('decode_failed');
      }
      const drawn = fittedImageRect(source.box, resource, source.aspect);
      if (drawn.width > source.box.width + 1e-6 || drawn.height > source.box.height + 1e-6) {
        source.clips.push(corners(source.matrix, source.box));
      }
      const measured = bounds(corners(source.matrix, source.box));
      const off = ['left', 'top', 'right', 'bottom'].some((side) => !(Math.abs(measured[side] - source.rendered[side]) <= MATCH_TOLERANCE_PX));
      if (off) throw new Refusal('transform_mismatch');
      const quad = corners(source.matrix, drawn);
      const visible = [quad, ...source.clips].map(bounds).reduce((a, b) => ({
        left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
        right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
      }));
      if (!(visible.right > visible.left && visible.bottom > visible.top)) throw new Refusal('invalid_clip');
      artwork.set(image, {
        resource,
        visible,
        placement: {
          key: resource.key,
          art: image.parentNode.getAttribute('data-elevation-art') || null,
          quad: local(quad),
          clips: source.clips.map(local),
        },
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      refusals.push(error?.reason || 'unreadable');
    }
  }

  while (artwork.size) {
    const order = paintOrder(paintedUnits(root, artwork, readStyle));
    if (!order.refused) {
      const placed = Array.from(artwork.values());
      return {
        placements: placed.map((entry) => entry.placement),
        resources: Object.fromEntries(placed.map(({ resource }) => [resource.key, resource])),
        foreground: order.foreground.map((unit) => unit.node),
        background: order.background.map((unit) => unit.node),
        removed: Array.from(artwork.keys()),
        refusals,
      };
    }
    artwork.delete(order.refused);
    refusals.push('stacking_order');
  }
  return { placements: [], resources: {}, foreground: [], background: [], removed: [], refusals };
}