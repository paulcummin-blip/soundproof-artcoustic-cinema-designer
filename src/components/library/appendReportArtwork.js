/**
 * appendReportArtwork.js
 * ----------------------
 * REPORT-09B. Paints a sheet's original artwork, then the drawing's foreground,
 * over the base page image that was prepared without them.
 *
 * Consumes placements measured from the rendered drawing: no position, size or
 * angle is decided here. Each distinct artwork is one PDF image object, shared by
 * every placement of that artwork in the document through its alias. A sheet
 * whose artwork is incomplete is refused, never issued with a missing cabinet.
 */

export class ReportArtworkError extends Error {
  constructor(message) { super(message); this.reportArtwork = true; }
}

const POINTS_PER_MM = 72 / 25.4;
const number = (value) => {
  if (!Number.isFinite(value)) throw new ReportArtworkError('Artwork placement is not measurable');
  return String(Number(value.toFixed(5)));
};

/** @param {{x:number,y:number,width:number}} frame the page image's rectangle, in mm */
export function appendReportArtwork(pdf, artwork, frame) {
  if (!artwork) return;
  if (!artwork.count || artwork.placements?.length !== artwork.count || !(artwork.pageWidthPx > 0)) {
    throw new ReportArtworkError('Report artwork is incomplete');
  }
  try {
    const mmPerPx = frame.width / artwork.pageWidthPx;
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const toPoint = ([x, y]) => [
      (frame.x + x * mmPerPx) * POINTS_PER_MM,
      (pageHeightMm - frame.y - y * mmPerPx) * POINTS_PER_MM,
    ];
    const write = (...parts) => pdf.internal.write(parts.join(' '));
    const onePoint = 1 / pdf.internal.scaleFactor;

    for (const placement of artwork.placements) {
      const resource = artwork.resources?.[placement.key];
      if (!resource?.dataUrl) throw new ReportArtworkError('Report artwork source is missing');
      const [topLeft, topRight, , bottomLeft] = placement.quad.map(toPoint);
      write('q');
      for (const clip of placement.clips) {
        clip.map(toPoint).forEach(([x, y], index) => write(number(x), number(y), index ? 'l' : 'm'));
        write('h W n');
      }
      write(
        number(topRight[0] - topLeft[0]), number(topRight[1] - topLeft[1]),
        number(topLeft[0] - bottomLeft[0]), number(topLeft[1] - bottomLeft[1]),
        number(bottomLeft[0]), number(bottomLeft[1]), 'cm',
      );
      // One point square at the origin: the matrix above is the whole placement.
      pdf.addImage(resource.dataUrl, 'PNG', 0, pageHeightMm - onePoint, onePoint, onePoint, `report-art-${placement.key}`, 'FAST');
      write('Q');
    }

    for (const overlay of artwork.overlays || []) {
      pdf.addImage(overlay.dataUrl, 'PNG',
        frame.x + overlay.x * mmPerPx, frame.y + overlay.y * mmPerPx,
        overlay.width * mmPerPx, overlay.height * mmPerPx, undefined, 'FAST');
    }
  } catch (error) {
    throw error?.reportArtwork ? error : new ReportArtworkError(error?.message || 'Report artwork could not be embedded');
  }
}