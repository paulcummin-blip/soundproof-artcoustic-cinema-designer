import { appendReportArtwork } from './appendReportArtwork.js';

// Preserve the established A4 fitting, PNG bytes and lossless compression in both paths.
// Returns the milliseconds spent embedding original artwork.
export function appendReportPage(pdf, raster, paper, index) {
  let width = paper.widthMm;
  let height = raster.height / raster.width * width;
  if (height > paper.heightMm) {
    height = paper.heightMm;
    width = raster.width / raster.height * height;
  }
  if (index > 0) pdf.addPage();
  const x = paper.marginMm + (paper.widthMm - width) / 2;
  pdf.addImage(raster.dataUrl, 'PNG',
    x,
    paper.marginMm, width, height, undefined, 'FAST');
  if (!raster.artwork) return 0;
  // REPORT-09B: an elevation sheet's original artwork stays its own PDF image.
  const started = performance.now();
  appendReportArtwork(pdf, raster.artwork, { x, y: paper.marginMm, width });
  return performance.now() - started;
}