/**
 * translatedComposition.js
 * ------------------------
 * ADI-INT-02. Prepares a translated copy of a document's REAL print composition, in a
 * document of its own. The mounted English page is only cloned, never touched. The pages,
 * figures and pagination are the document's own: the Client Proposal is paged by its
 * browser compositor here, and the Technical Report by its continuation composer during the
 * capture. The existing capture then makes the PDF.
 */
import { captureCompositionToPdf, captureDocumentHtml, captureStylesMarkup } from '@/components/library/compositionCapture';
import { reportFontCSS, reportFontSource } from '@/components/library/reportCaptureFont';
import { snapshotIssuedComposition } from '@/components/library/issuedDocument/recordIssuedExport';
import { ISSUED_DOCUMENT_COMPOSITION, ISSUED_DOCUMENT_TYPE } from '@/components/library/issuedDocument/issuedDocumentTypes';
import { composeBrowserProposal } from '@/components/proposal/export/browserProposalComposition';
import { describePrintReadinessFailure, preparePrintDocument, withDeadline, PRINT_READINESS_BUDGET_MS } from '@/components/report/printReadiness';
import { photoSpaces } from '@/components/proposal/editor/photoSpaces';
import { applyPhotos, photoStyle } from '@/components/proposal/editor/prepareReview';
import { measureLayout } from './layoutCheck';
import { pageFrames, printedPassages, readPassages, writePassages } from './passages';

const KIND = {
  technical: { documentType: ISSUED_DOCUMENT_TYPE.TRANSLATED_REPORT, extra: ['Continued'] },
  proposal: { documentType: ISSUED_DOCUMENT_TYPE.TRANSLATED_PROPOSAL, extra: [] },
};

/** The mounted English composition, cloned once, with the proposal's approved photograph choices. */
export function cloneEnglish(type, { photoLayout = '' } = {}) {
  const composition = ISSUED_DOCUMENT_COMPOSITION[KIND[type].documentType];
  const node = document.querySelector(composition.nodeSelector)?.cloneNode(true);
  if (!node) throw new Error('The English document is not ready yet.');
  if (photoLayout) {
    applyPhotos(node, JSON.parse(photoLayout));
    if(JSON.parse(node.dataset.unplacedPhotos||'[]').length)throw Error('A photograph needs repositioning before translation.');
  }
  return { composition, photoLayout, nodeHtml: node.outerHTML.replace(/<\/script/gi, '<\\/script'), styles: captureStylesMarkup(document) };
}

/** Runs `work` on a disposable copy laid out exactly as it prints. */
async function withCopy({ composition, nodeHtml, styles }, work, { ready = true } = {}) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = 'Document translation';
  frame.classList.add('rr-block');
  frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${composition.pageFrame?.widthMm || 186}mm;height:4000px;border:0;background:#fff;`;
  document.body.appendChild(frame);
  try {
    const copy = frame.contentDocument;
    copy.open();
    copy.write(captureDocumentHtml({ nodeHtml, bodyClass: composition.bodyClass, styles: `${styles}\n${reportFontCSS}` }));
    copy.close();
    // The read-only clone is discarded immediately after extracting passages.
    // Let the embedded font finish first so removal cannot cancel the next frame's load.
    if (!ready && copy.fonts?.load) {
      try {
        await withDeadline(copy.fonts.load('16px "Didact Gothic"'), PRINT_READINESS_BUDGET_MS.fonts);
      } catch {
        throw new Error('The document font could not be loaded. Reopen the translation to try again.');
      }
    }
    const root = copy.querySelector(composition.nodeSelector);
    if (ready) {
      // Off-screen frames can stop receiving animation ticks. The visible host
      // supplies the clock while every measurement still uses the cloned document.
      const readiness = await preparePrintDocument({ win: frame.ownerDocument.defaultView, doc: copy, root });
      if (!readiness.ready) throw new Error(describePrintReadinessFailure(readiness) + (readiness.diagnostics?.conditionNotMet ? " (" + readiness.diagnostics.conditionNotMet + ")" : ""));
    }
    return await work(root, copy);
  } finally { frame.remove(); }
}

const read = (root, type, composition) => readPassages(root, composition.pageSelector, KIND[type].extra);

export function readEnglish(type, options) {
  const english = cloneEnglish(type, options);
  return withCopy(english, (root) => read(root, type, english.composition).passages, { ready: false });
}

const refuseLayout = (problems) => {
  throw new Error(`The translation does not fit the page. Shorten: ${problems.slice(0, 4).join(' ')}${problems.length > 4 ? ` And ${problems.length - 4} more.` : ''}`);
};

/**
 * @param {Object} input
 * @param {Object} input.english  from cloneEnglish, the composition the export was authorised for
 * @param {Object} input.authorised  the server's export answer: the English and its translation
 * @returns {Promise<Object>} the composition snapshot, ready for the existing capture
 */
export async function composeTranslation({ type, english, authorised }) {
  const { composition } = english;
  const { documentType, extra } = KIND[type];
  // Key Performance Highlights fits one sheet by withholding its least important rows. A
  // longer language must never withhold a row the English document prints.
  const printed = type === 'proposal'
    ? await withCopy(english, (root, copy) => { read(root, type, composition); composeBrowserProposal(copy); return printedPassages(root); })
    : null;
  return withCopy(english, async (root, copy) => {
    const page = read(root, type, composition);
    if (JSON.stringify(page.passages) !== JSON.stringify(authorised.english)) throw new Error('The English document changed. Reopen the translation before creating the PDF.');
    const frames = pageFrames(root, composition.pageSelector);
    const check = measureLayout(root, frames);
    writePassages(page, authorised.sections);
    // Reserve the gap between longer translated role names and the model.
    for (const row of root.querySelectorAll('[data-product-summary-row]')) {
      row.style.gridTemplateColumns = '42mm minmax(0, 1fr)';
      row.style.overflowWrap = 'anywhere';
    }
    copy.documentElement.lang = authorised.locale;
    root.setAttribute('lang', authorised.locale);
    if (extra.length) {
      const id = Object.keys(page.passages).find((key) => page.passages[key] === extra[0]);
      root.setAttribute('data-continued-label', authorised.sections[id]);
    }
    const problems = check();
    if (problems.length) refuseLayout(problems);
    if (printed) {
      composeBrowserProposal(copy);
      if (english.photoLayout) {
        const {unused}=await photoSpaces(root,JSON.parse(english.photoLayout),photoStyle);
        if(unused.length) throw new Error('A photograph no longer fits the translated page. Check the wording and images before exporting.');
      }
      const kept = printedPassages(root);
      const lost = [...printed].filter((id) => !kept.has(id));
      if (lost.length) throw new Error(`The translation is too long to keep every row of a summary. Shorten: ${lost.slice(0, 3).map((id) => `“${authorised.sections[id]}”`).join(', ')}.`);
    }
    return { ...snapshotIssuedComposition(documentType, root), styles: english.styles };
  });
}

/** The PDF, through the same capture every issued document uses. It refuses a page that overflows. */
export async function captureTranslation(snapshot, onProgress = () => {}) {
  // Page text is painted with the fonts of THIS document. The embedded face is loaded here
  // first, so no page can be drawn in a substitute while the web font is still arriving.
  const face = await new FontFace('Didact Gothic', reportFontSource).load();
  document.fonts.add(face);
  try { return await captureCompositionToPdf({ ...snapshot, styles: `${snapshot.styles}\n${reportFontCSS}`, onProgress }); }
  finally { document.fonts.delete(face); }
}

export const translatedDocumentType = (type) => KIND[type].documentType;