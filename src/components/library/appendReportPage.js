// Preserve the established A4 fitting, PNG bytes and lossless compression in both paths.
export function appendReportPage(pdf, raster, paper, index) {
  let width = paper.widthMm;
  let height = raster.height / raster.width * width;
  if (height > paper.heightMm) {
    height = paper.heightMm;
    width = raster.width / raster.height * height;
  }
  if (index > 0) pdf.addPage();
  pdf.addImage(raster.dataUrl, 'PNG',
    paper.marginMm + (paper.widthMm - width) / 2,
    paper.marginMm, width, height, undefined, 'FAST');
}
