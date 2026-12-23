/**
 * REPORT-09B.2. PROOF ONLY. One real report capture, then six PDFs' worth of
 * sheets assembled by the report's own page assembly from that single capture.
 * Nothing is uploaded, registered or recorded.
 */
import { jsPDF } from 'jspdf';
import { appendReportPage } from '@/components/library/appendReportPage';
import { captureCompositionToPdf, captureStylesMarkup } from '@/components/library/compositionCapture';
import { ISSUED_DOCUMENT_COMPOSITION, ISSUED_DOCUMENT_TYPE } from '@/components/library/issuedDocument/issuedDocumentTypes';
import { TREATMENT_IDS, TREATMENTS } from './artworkTreatments';
import { openProofPdf } from './inspectProofPdf';
import { clearSpeaker, measureTreatments } from './measureTreatments';
import { createTreatmentDesk } from './treatedArtwork';

const newPdf = () => new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

/** Capture the three elevation sheets once, through the normal report path. */
export async function captureProofSheets(node) {
  const { pageSelector, bodyClass } = ISSUED_DOCUMENT_COMPOSITION[ISSUED_DOCUMENT_TYPE.PROJECT];
  let captured = null;
  await captureCompositionToPdf({
    nodeHtml: node.outerHTML, pageSelector, bodyClass, publishArtwork: true, styles: captureStylesMarkup(),
    onPagesPrepared: (rasters, paper) => { captured = { rasters, paper }; },
  });
  return { ...captured, treat: createTreatmentDesk() };
}

/** Labels sit in the paper margin, outside the sheet, so the sheet is unchanged. */
function label(pdf, text) {
  pdf.setFontSize(9);
  pdf.setTextColor(33, 52, 40);
  pdf.text(text, 12, 8);
}

function addDetailSheet(pdf, sheets, title) {
  pdf.addPage();
  label(pdf, `${title} · enlarged artwork, for comparison only`);
  const cell = { width: 88, height: 80 };
  sheets.forEach(({ id, raster, placements }, index) => {
    const shown = placements[clearSpeaker(placements)];
    const { crop, source } = shown;
    const scale = Math.min(cell.width / crop.width, cell.height / crop.height);
    const x = 12 + (index % 2) * 98;
    const y = 22 + Math.floor(index / 2) * 90;
    pdf.text(TREATMENTS[id].label, x, y - 3);
    pdf.saveGraphicsState();
    pdf.rect(x, y, crop.width * scale, crop.height * scale, null);
    pdf.clip();
    pdf.discardPath();
    // The same embedded image the sheet above uses, through its own alias.
    pdf.addImage(raster.artwork.resources[shown.key].dataUrl, 'PNG', x - crop.x * scale, y - crop.y * scale,
      source.width * scale, source.height * scale, `report-art-${shown.key}`, 'FAST');
    pdf.restoreGraphicsState();
  });
}

/** Six labelled sheets at true page size, one per candidate, then the enlarged details. */
export async function buildComparison({ rasters, paper, treat }, sheetIndex, title) {
  const sheets = [];
  for (const id of TREATMENT_IDS) sheets.push({ id, ...(await treat(rasters[sheetIndex], paper, id)) });
  const pdf = newPdf();
  sheets.forEach(({ id, raster }, index) => {
    appendReportPage(pdf, raster, paper, index);
    label(pdf, `${title} · ${TREATMENTS[id].label}`);
  });
  if (sheets[0].placements.length) addDetailSheet(pdf, sheets, title);
  const blob = pdf.output('blob');
  const opened = await openProofPdf(blob);
  return { blob, pdf: opened, sheets, kb: Math.round(blob.size / 1024), measures: await measureTreatments(opened, sheets) };
}

/** Front, left and right for one candidate, exactly as a report would hold them. */
export async function buildCandidate({ rasters, paper, treat }, id) {
  const pdf = newPdf();
  for (let index = 0; index < rasters.length; index += 1) {
    appendReportPage(pdf, (await treat(rasters[index], paper, id)).raster, paper, index);
  }
  return pdf.output('blob');
}