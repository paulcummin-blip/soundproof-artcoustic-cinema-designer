/**
 * REPORT-09B. Runs the real report capture on the proof composition twice, once
 * flattened and once with original artwork, and compares the two finished PDFs.
 * Nothing is uploaded or recorded.
 */
import { captureCompositionToPdf, captureStylesMarkup } from '@/components/library/compositionCapture';
import { beginExportDiagnostics } from '@/components/library/exportDiagnostics';
import { ISSUED_DOCUMENT_COMPOSITION, ISSUED_DOCUMENT_TYPE } from '@/components/library/issuedDocument/issuedDocumentTypes';
import { listPageImages, measureInk, openProofPdf, renderArea } from './inspectProofPdf';
import { applyFault } from './proofFaults';

export const PROOF_PAGES = ['Front', 'Left', 'Right'];
/** Page and foreground images are drawn at the sheet's 3× (11.3 px per mm); artwork is denser. */
const isArtwork = (image) => image.width / image.wMm > 13;

async function capture(node, publishArtwork, fault = 'none') {
  const { pageSelector, bodyClass } = ISSUED_DOCUMENT_COMPOSITION[ISSUED_DOCUMENT_TYPE.PROJECT];
  const input = { nodeHtml: node.outerHTML, pageSelector, bodyClass, publishArtwork, styles: captureStylesMarkup() };
  if (fault === 'retry') {
    // The same export, stopped after its pages were captured, then run again.
    input.retrySnapshot = { nodeHtml: input.nodeHtml, styles: input.styles, pageSelector, bodyClass };
    const interrupt = ({ stage }) => { if (stage === 'assemble') throw new Error('proof interruption'); };
    await captureCompositionToPdf({ ...input, onProgress: interrupt }).catch((error) => {
      if (error.message !== 'proof interruption') throw error;
    });
  }
  const recorder = beginExportDiagnostics({});
  const undo = applyFault(fault);
  const started = performance.now();
  let result;
  try { result = await captureCompositionToPdf(input); } finally { undo(); }
  const totalMs = Math.round(performance.now() - started);
  const evidence = recorder.finish('completed');
  return {
    reused: (evidence?.dr || []).filter((entry) => entry.src === 'cached').length,
    blob: result.blob,
    pdf: await openProofPdf(result.blob),
    pages: result.pageCount,
    totalMs,
    prepareMs: evidence?.st?.drawing_prepare?.ms ?? null,
    kb: Math.round(result.blob.size / 1024),
    artwork: evidence?.art || null,
  };
}

const FINE = 12;

/** How far the foreground's top and left edges moved between the two PDFs, in mm. */
async function foregroundShift(before, after, page, [left, top, right, bottom]) {
  const midX = (left + right) / 2;
  const midY = (top + bottom) / 2;
  const boxes = { y: [midX - 3, bottom - 8, midX + 3, bottom + 4], x: [left - 4, midY - 3, left + 8, midY + 3] };
  const shift = {};
  for (const axis of ['x', 'y']) {
    const [a, b] = [await renderArea(after.pdf, page, FINE, boxes[axis]), await renderArea(before.pdf, page, FINE, boxes[axis])].map(measureInk);
    shift[axis] = (a[axis] - b[axis]) * 25.4 / 96 / FINE;
  }
  return shift;
}

/** Mean absolute difference of one whole sheet between the two PDFs, 0 to 255. */
async function sheetDifference(before, after, page) {
  const [a, b] = [await renderArea(after.pdf, page, 2), await renderArea(before.pdf, page, 2)]
    .map((canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data);
  let total = 0;
  for (let i = 0; i < a.length; i += 4) total += Math.abs(a[i] - b[i]);
  return total / (a.length / 4);
}

export async function runElevationProof(node, fault = 'none') {
  // The first capture in a session pays one-off costs, so it is not the one timed.
  const cold = await capture(node, false);
  const after = await capture(node, true, fault);
  const before = fault === 'none' ? await capture(node, false) : cold;
  before.coldMs = cold.totalMs;
  const placements = [];
  const layers = [];
  for (let page = 1; page <= after.pages; page += 1) {
    const images = await listPageImages(after.pdf, page);
    const front = images.filter((image) => !isArtwork(image) && image.wMm < 180);
    layers.push({
      page,
      before: (await listPageImages(before.pdf, page)).length,
      after: images.length,
      difference: await sheetDifference(before, after, page),
      shift: front.length ? await foregroundShift(before, after, page, front[0].box) : null,
    });
    for (const image of images.filter(isArtwork)) {
      const pad = 3;
      const box = [image.box[0] - pad, image.box[1] - pad, image.box[2] + pad, image.box[3] + pad];
      const [fine, fineBefore] = [await renderArea(after.pdf, page, 6, box), await renderArea(before.pdf, page, 6, box)];
      const [normal, normalBefore] = [await renderArea(after.pdf, page, 1, box), await renderArea(before.pdf, page, 1, box)];
      const [a, b, n, m] = [fine, fineBefore, normal, normalBefore].map(measureInk);
      const mmPerPx = 25.4 / 96 / 6;
      placements.push({
        page: PROOF_PAGES[page - 1], pageNumber: page, box, id: image.id,
        source: `${image.width}×${image.height}`,
        placed: `${image.wMm.toFixed(2)}×${image.hMm.toFixed(2)}`,
        angle: image.angle,
        shiftMm: Math.hypot(a.x - b.x, a.y - b.y) * mmPerPx,
        inkBefore: m.mean, inkAfter: n.mean, darkBefore: m.darkest, darkAfter: n.darkest,
      });
    }
  }
  return { before, after, placements, layers };
}