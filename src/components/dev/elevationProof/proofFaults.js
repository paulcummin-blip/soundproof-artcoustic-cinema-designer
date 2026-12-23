/**
 * REPORT-09B. Deliberate faults for the proof, applied from outside so the
 * publication code carries no test switches. Each returns its own undo.
 */
import { jsPDF } from 'jspdf';

export const PROOF_FAULTS = Object.freeze({
  none: 'Normal',
  decode: 'Artwork cannot be decoded',
  embed: 'Artwork cannot be embedded',
  retry: 'Interrupted, then recovered',
});

export function applyFault(fault) {
  if (fault === 'decode') {
    const context = CanvasRenderingContext2D.prototype;
    const original = context.getImageData;
    context.getImageData = () => { throw new Error('proof decode fault'); };
    return () => { context.getImageData = original; };
  }
  if (fault === 'embed') {
    // Assembled on this thread, where the PDF library's image call can be refused.
    const { Worker } = window;
    const { addImage } = jsPDF.API;
    window.Worker = class { constructor() { throw new Error('proof worker fault'); } };
    jsPDF.API.addImage = function refuseArtwork(...args) {
      if (args.some((arg) => String(arg).startsWith('report-art-'))) throw new Error('proof embed fault');
      return addImage.apply(this, args);
    };
    return () => { window.Worker = Worker; jsPDF.API.addImage = addImage; };
  }
  return () => {};
}