import React, { useEffect, useState } from "react";
import { TmpGenerateClientReport } from "@/pages/RP22ClientReport";
import { snapshotIssuedComposition } from "@/components/library/issuedDocument/recordIssuedExport";
import { ISSUED_DOCUMENT_COMPOSITION } from "@/components/library/issuedDocument/issuedDocumentTypes";
import { captureDocumentHtml } from "@/components/library/compositionCapture";
import { reportFontCSS } from "@/components/library/reportCaptureFont";
import { setReportPaper, preserveReportDrawingStyles, prepareReportClone } from "@/components/library/reportRasterFidelity";
import { normaliseCapturePresentation } from "@/components/library/captureGeometry";
import { centreCapturedRp22Labels } from "@/components/library/centreCapturedRp22Labels";
import { inlineSvgCaptureImages } from "@/components/library/inlineSvgCaptureImages";
import { applyPrintHeaderLogoSizing } from "@/components/report/printHeaderLogoSizing";
import { resolvePageComposer } from "@/components/library/issuedDocument/issuedDocumentPageComposers";

// TEMPORARY REPORT-05C probe: compares the sliced style copy with the original. Deleted after verification.
async function probe(setOut) {
  const out = {};
  const comp = ISSUED_DOCUMENT_COMPOSITION.project;
  const snap = snapshotIssuedComposition("project");
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;left:-20000px;top:0;width:186mm;height:4000px;border:0;background:#fff;";
  document.body.appendChild(frame);
  const d = frame.contentDocument;
  d.open();
  d.write(captureDocumentHtml({ nodeHtml: snap.nodeHtml, bodyClass: comp.bodyClass, styles: snap.styles + "\n" + reportFontCSS }));
  d.close();
  const win = frame.contentWindow;
  await new Promise((res) => (d.readyState === "complete" ? res() : win.addEventListener("load", res, { once: true })));
  setReportPaper(d, 186);
  await d.fonts.ready;
  normaliseCapturePresentation(d, comp.pageSelector);
  centreCapturedRp22Labels(d);
  await inlineSvgCaptureImages(d, new AbortController().signal, { includeHtmlImages: true });
  applyPrintHeaderLogoSizing(d);
  const composer = resolvePageComposer(comp.pageComposer);
  if (composer) await composer(d, { contentHeightMm: 273 });
  const cands = [...d.querySelectorAll(comp.pageSelector)];
  const pages = cands.filter((e) => !cands.some((o) => o !== e && o.contains(e)) && e.getBoundingClientRect().width > 1);
  out.pages = pages.length;
  out.svgNodes = d.querySelectorAll("svg *").length;

  const authored = preserveReportDrawingStyles(d);
  const viewport = { width: Math.round(186 * (96 / 25.4)), height: Math.max(d.documentElement.scrollHeight, 4000) };
  const prepareClone = (doc) => { normaliseCapturePresentation(doc, comp.pageSelector); prepareReportClone(doc, 186, authored); };
  const snapStyles = () => {
    const ifr = [...d.querySelectorAll("iframe")].pop();
    const res = [...ifr.contentDocument.querySelectorAll("svg *")].map((n) => n.getAttribute("style") || "");
    ifr.remove();
    return res;
  };
  const { prepareReportPages } = await import("@/components/library/preparedReportRaster");
  let last = performance.now(), blocked = 0, maxGap = 0;
  const tick = setInterval(() => { const t = performance.now(); const gap = t - last - 20; if (gap > 50) { blocked += gap; maxGap = Math.max(maxGap, gap); } last = t; }, 20);
  const t0 = performance.now();
  await prepareReportPages(d, pages, viewport, prepareClone, null);
  out.newPath = { ms: Math.round(performance.now() - t0), blockedMs: Math.round(blocked), maxGapMs: Math.round(maxGap) };
  clearInterval(tick);
  const styleNew = snapStyles();

  const { Context } = await import("html2canvas/dist/lib/core/context.js");
  const { Bounds } = await import("html2canvas/dist/lib/css/layout/bounds.js");
  const { DocumentCloner } = await import("html2canvas/dist/lib/dom/document-cloner.js");
  const bounds = new Bounds(0, 0, viewport.width, viewport.height);
  const context = new Context({ logging: false, allowTaint: false, useCORS: true, imageTimeout: 15000 }, bounds);
  pages.forEach((pg, i) => pg.setAttribute("data-raster-sheet", String(i)));
  const t1 = performance.now();
  const cl = new DocumentCloner(context, d.body, { allowTaint: false, inlineImages: false, copyStyles: false });
  out.oldConstructMs = Math.round(performance.now() - t1);
  pages.forEach((pg) => pg.removeAttribute("data-raster-sheet"));
  const fr = await cl.toIFrame(d, bounds);
  prepareClone(fr.contentDocument);
  const styleOld = snapStyles();
  out.compare = { nodes: styleNew.length, oldNodes: styleOld.length, diff: styleNew.filter((x, i) => x !== styleOld[i]).length };
  frame.remove();
  setOut(out);
}

export default function TmpReport05cProbe() {
  const [out, setOut] = useState(null);
  const [status, setStatus] = useState("waiting for report");
  useEffect(() => {
    let last = -1, stable = 0, started = false;
    const timer = setInterval(async () => {
      const n = document.querySelectorAll(".client-report-root .client-report-page, .client-report-root .report-page-block, .client-report-root .tech-param-page, .client-report-root .rp22-param-page").length;
      if (n === last && n > 10) stable += 1; else stable = 0;
      last = n;
      setStatus(`pages in document: ${n} (stable ${stable})`);
      if (stable >= 1 && !started) {
        started = true;
        clearInterval(timer);
        try { await probe(setOut); } catch (e) { setOut({ error: String(e?.stack || e).slice(0, 800) }); }
      }
    }, 2500);
    return () => clearInterval(timer);
  }, []);
  return (
    <div>
      <pre id="probe-out" style={{ position: "fixed", top: 0, left: 0, zIndex: 99999, background: "#fff", color: "#000", fontSize: 12, padding: 8, width: "100vw", maxHeight: "100vh", overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
        {out ? JSON.stringify(out) : status}
      </pre>
      <TmpGenerateClientReport reportIntent={{ exportPdf: false, updateReport: false, autoStore: false, regenerateIntent: false }} onStored={() => {}} />
    </div>
  );
}