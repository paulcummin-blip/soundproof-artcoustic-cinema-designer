import React, { useEffect, useState } from "react";
import { TmpGenerateClientReport } from "@/pages/RP22ClientReport";
import { snapshotIssuedComposition } from "@/components/library/issuedDocument/recordIssuedExport";
import { ISSUED_DOCUMENT_COMPOSITION } from "@/components/library/issuedDocument/issuedDocumentTypes";
import { captureDocumentHtml } from "@/components/library/compositionCapture";
import { reportFontCSS } from "@/components/library/reportCaptureFont";
import { setReportPaper } from "@/components/library/reportRasterFidelity";
import { normaliseCapturePresentation } from "@/components/library/captureGeometry";
import { centreCapturedRp22Labels } from "@/components/library/centreCapturedRp22Labels";
import { inlineSvgCaptureImages } from "@/components/library/inlineSvgCaptureImages";
import { applyPrintHeaderLogoSizing } from "@/components/report/printHeaderLogoSizing";
import { resolvePageComposer } from "@/components/library/issuedDocument/issuedDocumentPageComposers";

// TEMPORARY REPORT-05C probe (read-only): inspects the images on pages 3-5. Deleted after the investigation.
const mmv = (v) => Math.round((v / (96 / 25.4)) * 10) / 10;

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
  const chain = (el) => {
    const res = [];
    let n = el;
    for (let k = 0; k < 6 && n && n !== d.body; k += 1, n = n.parentElement) {
      const cs = win.getComputedStyle(n);
      res.push(`${n.tagName.toLowerCase()}.${String(n.className?.baseVal ?? n.className).slice(0, 36)} d=${cs.display} w=${cs.width} mw=${cs.maxWidth} fl=${cs.flex} pr=${cs.paddingRight} bx=${cs.boxSizing}`);
    }
    return res;
  };
  out.pages = pages.length;
  out.imgs = pages.slice(0, 12).map((pg, pi) => {
    const fe = pg.getBoundingClientRect();
    return {
      page: pi + 1,
      cls: String(pg.className).slice(0, 50),
      imgs: [...pg.querySelectorAll("img")].filter((im) => im.getBoundingClientRect().width > 1).map((im) => {
        const r = im.getBoundingClientRect();
        const cs = win.getComputedStyle(im);
        return { nat: `${im.naturalWidth}x${im.naturalHeight}`, w: mmv(r.width), gap: mmv(fe.right - r.right), cw: cs.width, mw: cs.maxWidth, d: cs.display, wa: im.getAttribute("width"), chain: chain(im) };
      }).slice(0, 3),
    };
  }).filter((x) => x.imgs.length && x.page >= 3);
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
      if (stable >= 4 && !started) {
        started = true;
        clearInterval(timer);
        try { await probe(setOut); } catch (e) { setOut({ error: String(e?.stack || e).slice(0, 800) }); }
      }
    }, 2500);
    return () => clearInterval(timer);
  }, []);
  return (
    <div>
      <pre id="probe-out" style={{ position: "fixed", top: 0, left: 0, zIndex: 99999, background: "#fff", color: "#000", fontSize: 10, padding: 8, width: "100vw", maxHeight: "100vh", overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
        {out ? JSON.stringify(out) : status}
      </pre>
      <TmpGenerateClientReport reportIntent={{ exportPdf: false, updateReport: false, autoStore: false, regenerateIntent: false }} onStored={() => {}} />
    </div>
  );
}