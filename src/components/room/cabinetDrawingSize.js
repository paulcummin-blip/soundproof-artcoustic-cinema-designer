/**
 * cabinetDrawingSize.js
 * ---------------------
 * REPORT-09B.2. The one size an elevation draws a physical product at: its own
 * dimensions through the drawing's own scale, and nothing else.
 *
 * There is deliberately no minimum. A product that is small in a large room is
 * drawn small. Being easy to select, keeping labels clear and staying legible are
 * separate concerns with their own allowances: the transparent interaction target
 * (FrontSpeakerArt), the annotation clearances (frontElevationAnnotationLayout)
 * and line weight. None of them may change this size.
 *
 * @param {number} widthM  the cabinet's projected width in the drawing plane
 * @param {number} heightM the cabinet's projected height in the drawing plane
 * @param {{spanM:number, heightM:number, drawW:number, drawH:number}} scale
 *   the room's drawn span and height, in metres and in drawing units
 */
export function cabinetDrawingSize(widthM, heightM, scale) {
  return {
    width: (widthM / scale.spanM) * scale.drawW,
    height: (heightM / scale.heightM) * scale.drawH,
  };
}