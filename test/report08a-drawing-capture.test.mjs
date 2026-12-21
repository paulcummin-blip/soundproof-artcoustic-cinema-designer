// REPORT-08A — the drawing capture rasterises each drawing ONCE.
//
// A drawing sheet is one drawing: the elevation `<svg>`, with the speaker faces
// and other illustrations drawn inside it as nested `<svg>` artwork. The capture
// used to rasterise every SVG on the sheet, including the nested ones. Because
// the outer drawing is replaced with an image first, each nested replacement
// landed on an already-detached node and was discarded — the serialise, decode,
// canvas and PNG-encode cost was paid in full for a bitmap nothing ever used.
//
// These tests hold both halves of the correction:
//   · the outermost drawing is the one that is rasterised, exactly once;
//   · the artwork inside it — nested SVGs, embedded images, definitions, clip
//     paths and transforms — is carried into that one raster, because it is part
//     of the element being serialised;
//   · a drawing that cannot be rasterised keeps the established fallback, so the
//     sheet is still sharpened rather than left worse than it was.
import test from 'node:test';
import assert from 'node:assert/strict';

import { rasteriseDrawingPage } from '../src/components/library/drawingCaptureRaster.js';
import { HIGH_RESOLUTION_CAPTURE_SCALE } from '../src/components/library/reportCaptureResolution.js';

/* ------------------------------------------------------------------ *
 * A minimal SVG DOM. It models only what the capture touches: element
 * order, parentage, attributes, cloning, replacement and layout size.
 * ------------------------------------------------------------------ */

class FakeNode {
  constructor(tag, attrs = {}) {
    this.tagName = tag;
    this.attributes = { ...attrs };
    this.children = [];
    this.parent = null;
    this.isConnected = true;
    this.style = {};
    this.box = { width: 200, height: 150 };
  }

  /** The nearest enclosing drawing, or null for a drawing that encloses nothing. */
  get ownerSVGElement() {
    let node = this.parent;
    while (node) {
      if (node.tagName === 'svg') return node;
      node = node.parent;
    }
    return null;
  }

  append(child) {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null; }

  cloneNode() {
    const copy = new FakeNode(this.tagName, this.attributes);
    copy.box = { ...this.box };
    for (const child of this.children) copy.append(child.cloneNode());
    return copy;
  }

  /**
   * A real replaceWith does nothing to a detached node. That is the behaviour the
   * wasted nested work depended on, so it is modelled rather than assumed.
   */
  replaceWith(node) {
    if (!this.parent) return false;
    const index = this.parent.children.indexOf(this);
    if (index < 0) return false;
    this.parent.children[index] = node;
    node.parent = this.parent;
    this.parent = null;
    this.isConnected = false;
    return true;
  }

  getBoundingClientRect() { return { ...this.box }; }
}

class FakePage {
  constructor(roots, id) {
    // The page itself is a container, so a root drawing has a parent and can be
    // replaced exactly as it is in the real clone.
    this.container = new FakeNode('#page');
    roots.forEach((root) => this.container.append(root));
    this.roots = this.container.children;
    this.id = id;
    this.ownerDocument = {
      createElement: (tag) => new FakeNode(tag),
    };
  }

  /** Document order, as a real querySelectorAll returns: a drawing precedes its own artwork. */
  querySelectorAll(selector) {
    assert.equal(selector, 'svg');
    const found = [];
    const walk = (node) => {
      if (node.tagName === 'svg') found.push(node);
      node.children.forEach(walk);
    };
    this.roots.forEach(walk);
    return found;
  }
}

/* ------------------------------------------------------------------ *
 * Browser surface. Every raster request is recorded so the test can
 * inspect exactly what was serialised and how many times.
 * ------------------------------------------------------------------ */

const serialised = [];
let failNextImage = false;
let imageCount = 0;

function installBrowser() {
  serialised.length = 0;
  failNextImage = false;
  imageCount = 0;

  const serialize = (node) => {
    const attrs = Object.entries(node.attributes).map(([k, v]) => ` ${k}="${v}"`).join('');
    return `<${node.tagName}${attrs}>${node.children.map(serialize).join('')}</${node.tagName}>`;
  };

  globalThis.XMLSerializer = class {
    serializeToString(node) { return serialize(node); }
  };
  globalThis.Blob = class {
    constructor(parts, options = {}) {
      this.parts = parts;
      this.type = options.type;
      serialised.push(String(parts.join('')));
    }
  };
  URL.createObjectURL = () => 'blob:report08a';
  URL.revokeObjectURL = () => {};

  globalThis.Image = class {
    set src(value) {
      this._src = value;
      imageCount += 1;
      setTimeout(() => {
        if (failNextImage) { failNextImage = false; this.onerror?.(new Error('decode failed')); return; }
        this.onload?.();
      }, 0);
    }
    get src() { return this._src; }
  };

  globalThis.document = {
    createElement(tag) {
      if (tag !== 'canvas') return new FakeNode(tag);
      return {
        width: 0,
        height: 0,
        getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }),
        toDataURL: () => 'data:image/png;base64,REPORT08A',
      };
    },
  };
}

/**
 * One drawing sheet: an outer elevation drawing with a nested speaker-face
 * illustration that carries an embedded image, a definition, a clip path and a
 * transform — the artwork the outer raster has to preserve.
 */
function drawingSheet() {
  const outer = new FakeNode('svg', { viewBox: '0 0 1200 900', class: 'elevation-drawing' });
  outer.box = { width: 200, height: 150 };

  const defs = new FakeNode('defs');
  defs.append(new FakeNode('clipPath', { id: 'cabinet-clip' }));
  outer.append(defs);

  const artwork = new FakeNode('svg', { viewBox: '0 0 60 40', transform: 'translate(10,20) scale(0.5)' });
  artwork.box = { width: 40, height: 30 };
  artwork.append(new FakeNode('image', { href: 'data:image/png;base64,FACE', width: '60', height: '40' }));
  artwork.append(new FakeNode('circle', { r: '12', transform: 'rotate(15)' }));
  outer.append(artwork);

  outer.append(new FakeNode('path', { d: 'M0 0 L1200 0', 'stroke-width': '0.4' }));
  return outer;
}

test('the outermost drawing is rasterised once, at the drawing-sheet capture scale', async () => {
  installBrowser();
  const sourceRoot = drawingSheet();
  const cloneRoot = sourceRoot.cloneNode();
  const sourcePage = new FakePage([sourceRoot], 'pdf-elevation-front');
  const clonePage = new FakePage([cloneRoot], 'pdf-elevation-front');

  const replaced = await rasteriseDrawingPage(sourcePage, clonePage, HIGH_RESOLUTION_CAPTURE_SCALE);

  assert.equal(replaced, 1, 'exactly one drawing is rasterised on the sheet');
  assert.equal(serialised.length, 1, 'exactly one raster request is made');
  assert.equal(imageCount, 1, 'exactly one bitmap is decoded');

  // The drawing was rasterised at 3× its layout box, so the sheet keeps the
  // detail the higher capture scale exists to give it.
  const markup = serialised[0];
  assert.match(markup, /width="600"/);
  assert.match(markup, /height="450"/);
});

test('the nested artwork is carried into the one outer raster', async () => {
  installBrowser();
  const sourceRoot = drawingSheet();
  const cloneRoot = sourceRoot.cloneNode();
  const sourcePage = new FakePage([sourceRoot], 'pdf-elevation-left');
  const clonePage = new FakePage([cloneRoot], 'pdf-elevation-left');

  await rasteriseDrawingPage(sourcePage, clonePage, HIGH_RESOLUTION_CAPTURE_SCALE);

  const markup = serialised[0];
  // Nested illustration, embedded image, definition, clip path and transforms.
  assert.match(markup, /<svg[^>]*viewBox="0 0 60 40"/, 'the nested illustration is inside the outer drawing');
  assert.match(markup, /<image[^>]*href="data:image\/png;base64,FACE"/, 'the embedded image is preserved');
  assert.match(markup, /<defs><clipPath id="cabinet-clip">/, 'definitions and clip paths are preserved');
  assert.match(markup, /transform="translate\(10,20\) scale\(0\.5\)"/, 'the nested transform is preserved');
  assert.match(markup, /transform="rotate\(15\)"/, 'the artwork transform is preserved');
  assert.match(markup, /stroke-width="0\.4"/, 'the drawing line weight is preserved');
});

test('the drawing is replaced by an image of exactly its own layout box', async () => {
  installBrowser();
  const sourceRoot = drawingSheet();
  const cloneRoot = sourceRoot.cloneNode();
  const sourcePage = new FakePage([sourceRoot], 'pdf-elevation-right');
  const clonePage = new FakePage([cloneRoot], 'pdf-elevation-right');

  await rasteriseDrawingPage(sourcePage, clonePage, HIGH_RESOLUTION_CAPTURE_SCALE);

  const replacement = clonePage.roots[0];
  assert.equal(replacement.tagName, 'img', 'the drawing is now an image');
  assert.equal(replacement.getAttribute('width'), '200');
  assert.equal(replacement.getAttribute('height'), '150');
  assert.equal(replacement.style.width, '200px');
  assert.equal(replacement.style.height, '150px');
  assert.equal(replacement.getAttribute('class'), 'elevation-drawing', 'the sheet keeps the drawing class');
});

test('a drawing that cannot be rasterised keeps the sheet, and its artwork is then sharpened instead', async () => {
  installBrowser();
  failNextImage = true; // the outer drawing fails to decode
  const sourceRoot = drawingSheet();
  const cloneRoot = sourceRoot.cloneNode();
  const sourcePage = new FakePage([sourceRoot], 'pdf-elevation-front');
  const clonePage = new FakePage([cloneRoot], 'pdf-elevation-front');

  const replaced = await rasteriseDrawingPage(sourcePage, clonePage, HIGH_RESOLUTION_CAPTURE_SCALE);

  // The outer drawing keeps its inline SVG, exactly as the established path
  // expects, and the nested illustration is still rasterised so the sheet is not
  // left worse than it was.
  assert.equal(clonePage.roots[0].tagName, 'svg', 'the outer drawing is left in place');
  assert.equal(replaced, 1, 'the nested artwork is captured instead');
  assert.equal(serialised.length, 2, 'the failed attempt plus the nested one');
});

test('a sheet whose drawings all fail is left exactly as it was', async () => {
  installBrowser();
  failNextImage = true;
  const outerOnly = new FakeNode('svg', { viewBox: '0 0 1200 900' });
  const sourcePage = new FakePage([outerOnly], 'pdf-elevation-left');
  const clonePage = new FakePage([outerOnly.cloneNode()], 'pdf-elevation-left');

  const replaced = await rasteriseDrawingPage(sourcePage, clonePage, HIGH_RESOLUTION_CAPTURE_SCALE);

  assert.equal(replaced, 0);
  assert.equal(clonePage.roots[0].tagName, 'svg');
});

test('a drawing too small to carry artwork is not rasterised at all', async () => {
  installBrowser();
  const tiny = new FakeNode('svg', { viewBox: '0 0 4 4' });
  tiny.box = { width: 4, height: 4 };
  const sourcePage = new FakePage([tiny], 'pdf-elevation-front');
  const clonePage = new FakePage([tiny.cloneNode()], 'pdf-elevation-front');

  assert.equal(await rasteriseDrawingPage(sourcePage, clonePage, 3), 0);
  assert.equal(serialised.length, 0, 'no raster is requested for a drawing that cannot be read');
});