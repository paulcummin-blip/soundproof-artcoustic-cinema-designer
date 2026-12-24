/**
 * layoutCheck.js
 * --------------
 * ADI-INT-02. A translation is usually longer than its English. Pages continue through the
 * documents' own pagination, and the capture already refuses a page that overflows. This
 * covers what neither of them measures: wording cut off inside a fixed box, and captions in
 * a drawing that run off it or into one another. The English layout is the baseline, so only
 * a fault the translation introduced is reported. Nothing is shrunk or restyled to fit.
 */

const TOLERANCE = 1.5;
const quote = (element) => `“${element.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)}”`;

function clipped(root, frames) {
  const found = [];
  const view = root.ownerDocument.defaultView;
  for (const frame of frames) {
    for (const element of frame.querySelectorAll('*')) {
      if (element.closest('svg') || !element.textContent.trim()) continue;
      const style = view.getComputedStyle(element);
      const across = style.overflowX !== 'visible' && element.scrollWidth - element.clientWidth > TOLERANCE;
      const down = style.overflowY !== 'visible' && element.scrollHeight - element.clientHeight > TOLERANCE;
      if (element.clientWidth && (across || down)) found.push(element);
    }
  }
  return found;
}

const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOLERANCE
  && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOLERANCE;

function captions(root) {
  const outside = [], touching = [];
  for (const svg of root.querySelectorAll('svg')) {
    if (svg.ownerSVGElement) continue;
    const frame = svg.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('text')].filter((text) => text.textContent.trim()).map((text) => ({ text, box: text.getBoundingClientRect() })).filter(({ box }) => box.width);
    texts.forEach(({ text, box }, index) => {
      if (box.left < frame.left - TOLERANCE || box.right > frame.right + TOLERANCE || box.top < frame.top - TOLERANCE || box.bottom > frame.bottom + TOLERANCE) outside.push(text);
      for (const other of texts.slice(index + 1)) if (overlaps(box, other.box)) touching.push([text, other.text]);
    });
  }
  return { outside, touching };
}

/** Measure the English first, then call the returned check once the translation is in place. */
export function measureLayout(root, frames) {
  const before = { clipped: new Set(clipped(root, frames)), ...captions(root) };
  const outside = new Set(before.outside);
  const pairs = new Map();
  before.touching.forEach(([a, b]) => pairs.set(a, (pairs.get(a) || new Set()).add(b)));
  return () => {
    const after = captions(root);
    const problems = [
      ...clipped(root, frames).filter((element) => !before.clipped.has(element)).map((element) => `${quote(element)} is cut off in its box.`),
      ...after.outside.filter((text) => !outside.has(text)).map((text) => `${quote(text)} runs off its drawing.`),
      ...after.touching.filter(([a, b]) => !pairs.get(a)?.has(b)).map(([a, b]) => `${quote(a)} runs into ${quote(b)}.`),
    ];
    return [...new Set(problems)];
  };
}