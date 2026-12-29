import { PX_PER_MM } from './proposalPageGeometry.js';

// Prefer the drawing, but let either image use the height the other cannot use
// at full width. A single image can use all of the reserved media space.
export function overviewImageHeights(available, photoMax, drawingMax) {
  const total = Math.min(available, photoMax + drawingMax);
  const drawing = Math.min(drawingMax, Math.max(total * 0.57, total - photoMax));
  return [total - drawing, drawing];
}

export function fitCinemaOverview(page, measure) {
  page.querySelectorAll('figcaption').forEach(node => node.style.setProperty('overflow-wrap', 'anywhere', 'important'));
  const slots = ['.pp-cinema-photo', '.pp-cinema-room'].map(selector => {
    const block = page.querySelector(selector);
    const image = block?.querySelector('img');
    if (!image || block.hidden) return null;
    const ratio = image.naturalWidth / image.naturalHeight;
    const width = block.clientWidth;
    if (!Number.isFinite(ratio) || ratio <= 0 || width <= 0) return null;
    return { frame: image.parentElement, ratio, width };
  });
  const setWidths = (heights) => slots.forEach((slot, index) => {
    if (slot) slot.frame.style.setProperty('--glance-media-width', `${Math.min(slot.width, heights[index] * slot.ratio)}px`);
  });

  // Collapse only the picture boxes for measurement. The actual caption,
  // heading, row heights, margins and gaps stay in the printable page frame.
  setWidths([0, 0]);
  const fixed = measure(page);
  const maxima = slots.map(slot => slot ? slot.width / slot.ratio : 0);
  let available = fixed.budget - fixed.used - 3 * PX_PER_MM;
  for (let attempt = 0; attempt < 3 && available > 0; attempt++) {
    setWidths(overviewImageHeights(available, ...maxima));
    const measured = measure(page);
    if (measured.fits) return true;
    // Allow for any extra measured space from a deliberately edited photo crop.
    available -= Math.max(PX_PER_MM, measured.used - measured.budget + PX_PER_MM);
  }
  return false;
}