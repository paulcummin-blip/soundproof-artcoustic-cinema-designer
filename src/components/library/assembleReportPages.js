import { pageCaptureFailure } from '@/components/library/capturePagePng';
import { appendReportPage } from './appendReportPage.js';

/** Let input and paint run. `scheduler.yield` is absent in Safari, so a frame is used there. */
function yieldFrame() {
  if (globalThis.scheduler?.yield) return globalThis.scheduler.yield();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => { if (!settled) { settled = true; resolve(); } };
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
    if (raf) raf(() => setTimeout(done, 0));
    // A hidden tab never paints: assembly always continues.
    setTimeout(done, 50);
  });
}

/** Assemble the page images on this thread, when the assembly worker could not. */
export async function assembleReportPages(pdf, rasters, paper, signal) {
  let pageCount = 0;
  let artworkMs = 0;
  for (let index = 0; index < rasters.length; index += 1) {
    if (index && index % 3 === 0) {
      await yieldFrame();
      signal.throwIfAborted();
    }
    if (!rasters[index]) continue;
    try {
      artworkMs += appendReportPage(pdf, rasters[index], paper, pageCount);
    } catch (error) {
      const failure = pageCaptureFailure(error, {
        pageNumber: index + 1,
        operation: 'pdf_png_embedding',
        heading: null,
      });
      failure.reportArtwork = error?.reportArtwork === true;
      throw failure;
    }
    pageCount += 1;
  }
  return { pageCount, artworkMs };
}