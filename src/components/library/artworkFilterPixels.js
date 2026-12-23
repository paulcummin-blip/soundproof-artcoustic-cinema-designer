/**
 * artworkFilterPixels.js
 * ----------------------
 * REPORT-09B. Reproduces the drawing's OWN artwork filter on the original artwork
 * pixels, at the source file's native resolution.
 *
 * The approved drawings place manufacturer artwork through an SVG filter (the
 * white-page knock-out, and the line-art treatment some soundbars carry). A PDF
 * image cannot carry an SVG filter, so the same filter, read from the drawing
 * itself, is applied to the full-resolution source once. No treatment is defined
 * here: a filter this module cannot reproduce exactly returns null, and that
 * placement keeps the established flattened drawing.
 *
 * Pure: element reads and arithmetic only.
 */

const numbers = (value) => String(value || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);

function transferFunction(element) {
  const type = element.getAttribute('type');
  if (type === 'identity') return null;
  if (type === 'linear') {
    const slope = element.hasAttribute('slope') ? Number(element.getAttribute('slope')) : 1;
    const intercept = Number(element.getAttribute('intercept')) || 0;
    return Number.isFinite(slope) ? { type, slope, intercept } : undefined;
  }
  if (type === 'table') {
    const table = numbers(element.getAttribute('tableValues'));
    return table.length > 1 && table.every(Number.isFinite) ? { type, table } : undefined;
  }
  return undefined;
}

/** The filter's operations in order, or null when any part is not reproducible. */
export function readArtworkFilter(filter) {
  if (!filter) return null;
  if (filter.getAttribute('color-interpolation-filters') !== 'sRGB') return null;
  const operations = [];
  for (const primitive of Array.from(filter.children)) {
    // A chain only: a named input or result is a graph this module does not model.
    if (primitive.hasAttribute('in') || primitive.hasAttribute('result')) return null;
    const name = primitive.localName;
    if (name === 'feColorMatrix' && primitive.getAttribute('type') === 'matrix') {
      const matrix = numbers(primitive.getAttribute('values'));
      if (matrix.length !== 20 || !matrix.every(Number.isFinite)) return null;
      operations.push({ op: 'matrix', matrix });
    } else if (name === 'feComponentTransfer') {
      const channels = [null, null, null, null];
      for (const child of Array.from(primitive.children)) {
        const index = ['feFuncR', 'feFuncG', 'feFuncB', 'feFuncA'].indexOf(child.localName);
        const fn = index < 0 ? undefined : transferFunction(child);
        if (fn === undefined) return null;
        channels[index] = fn;
      }
      operations.push({ op: 'transfer', channels });
    } else {
      return null;
    }
  }
  return operations.length ? operations : null;
}

const unit = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);

function lookup(fn) {
  const values = new Float32Array(256);
  for (let index = 0; index < 256; index += 1) {
    const c = index / 255;
    if (!fn) values[index] = c;
    else if (fn.type === 'linear') values[index] = unit(fn.slope * c + fn.intercept);
    else {
      const last = fn.table.length - 1;
      const k = Math.min(Math.floor(c * last), last - 1);
      values[index] = unit(fn.table[k] + (c * last - k) * (fn.table[k + 1] - fn.table[k]));
    }
  }
  return values;
}

/** Apply the operations to unpremultiplied RGBA bytes, in place. */
export function applyArtworkFilter(data, operations) {
  for (const operation of operations) {
    if (operation.op === 'matrix') {
      const m = operation.matrix;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] / 255;
        const g = data[i + 1] / 255;
        const b = data[i + 2] / 255;
        const a = data[i + 3] / 255;
        for (let row = 0; row < 4; row += 1) {
          const o = row * 5;
          data[i + row] = Math.round(255 * unit(m[o] * r + m[o + 1] * g + m[o + 2] * b + m[o + 3] * a + m[o + 4]));
        }
      }
    } else {
      const tables = operation.channels.map(lookup);
      for (let i = 0; i < data.length; i += 4) {
        for (let c = 0; c < 4; c += 1) data[i + c] = Math.round(255 * tables[c][data[i + c]]);
      }
    }
  }
  return data;
}