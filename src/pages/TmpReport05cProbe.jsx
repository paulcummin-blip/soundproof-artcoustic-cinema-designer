import React, { useEffect, useState } from "react";
import { TmpGenerateClientReport } from "@/pages/RP22ClientReport";
import { snapshotIssuedComposition } from "@/components/library/issuedDocument/recordIssuedExport";
import { ISSUED_DOCUMENT_COMPOSITION } from "@/components/library/issuedDocument/issuedDocumentTypes";
import { captureDocumentHtml } from "@/components/library/compositionCapture";
import { reportFontCSS } from "@/components/library/reportCaptureFont";
import { setReportPaper, prepareReportClone, preserveReportDrawingStyles, checkReportFrame } from "@/components/library/reportRasterFidelity";
import { normaliseCapturePresentation } from "@/components/library/captureGeometry";
import { centreCapturedRp22Labels } from "@/components/library/centreCapturedRp22Labels";
import { inlineSvgCaptureImages } from "@/components/library/inlineSvgCaptureImages";
import { applyPrintHeaderLogoSizing } from "@/components/report/printHeaderLogoSizing";
import { resolvePageComposer } from "@/components/library/issuedDocument/issuedDocumentPageComposers";
import { captureViewport } from "@/components/library/compositionPageRaster";
import { Context } from "html2canvas/dist/lib/core/context.js";
import { CacheStorage } from "html2canvas/dist/lib/core/cache-storage.js";
import { Bounds } from "html2canvas/dist/lib/css/layout/bounds.js";
import "html2canvas/dist/lib/dom/node-parser.js";
import { DocumentCloner } from "html2canvas/dist/lib/dom/document-cloner.js";
import { FontMetrics } from "html2canvas/dist/lib/render/font-metrics.js";

// TEMPORARY REPORT-05C probe. Mounts the saved report WITHOUT storing it and times each step of
// the prepared clone. Deleted after the investigation.
const now = () => performance.now();
const r = (v) => Math.round(v);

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
  await Promise.all([...new Set([...d.querySelectorAll("p,td,th,h1,h2,h3,span,div")].slice(0, 400).map((n) => win.getComputedStyle(n).fontFamily))].map((f) => d.fonts.load(`16px ${f}`).catch(() => null)));
  await d.fonts.ready;
  normaliseCapturePresentation(d, comp.pageSelector);
  centreCapturedRp22Labels(d);
  await inlineSvgCaptureImages(d, new AbortController().signal, { includeHtmlImages: true });
  applyPrintHeaderLogoSizing(d);
  const composer = resolvePageComposer(comp.pageComposer);
  if (composer) await composer(d, { contentHeightMm: 273 });
  const cands = [...d.querySelectorAll(comp.pageSelector)];
  const pages = cands.filter((e) => !cands.some((o) => o !== e && o.contains(e)) && e.getBoundingClientRect().width > 1);
  const authored = preserveReportDrawingStyles(d);
  const viewport = captureViewport(frame, pages);
  viewport.width = Math.round(186 * (96 / 25.4));

  const imgs = [...d.images];
  out.size = {
    pages: pages.length,
    elements: d.querySelectorAll("*").length,
    svgs: d.querySelectorAll("svg").length,
    svgNodes: d.querySelectorAll("svg *").length,
    imgs: imgs.length,
    imgDataMB: Math.round(imgs.reduce((s, i) => s + (i.getAttribute("src") || "").length, 0) / 1e5) / 10,
    uniqueImgs: new Set(imgs.map((i) => (i.getAttribute("src") || "").slice(-60))).size,
    styleChars: [...d.querySelectorAll("style")].reduce((s, e) => s + e.textContent.length, 0),
    styleEls: d.querySelectorAll("style").length,
    cssRules: [...d.styleSheets].reduce((s, sh) => { try { return s + sh.cssRules.length; } catch { return s; } }, 0),
  };

  // Main-thread blocking ticker.
  let last = now(), blockedMs = 0, maxGap = 0;
  const tick = setInterval(() => { const t = now(); const gap = t - last - 20; if (gap > 50) { blockedMs += gap; maxGap = Math.max(maxGap, gap); } last = t; }, 20);

  const probeStyle = d.createElement("style");
  probeStyle.textContent = 'body > div[style*="visibility: hidden"] > img[width="1"][height="1"] {display:inline !important;max-width:none !important}';
  d.head.appendChild(probeStyle);

  CacheStorage.setContext(window);
  const bounds = new Bounds(0, 0, viewport.width, viewport.height);
  const context = new Context({ logging: false, allowTaint: false, useCORS: true, imageTimeout: 15000 }, bounds);
  const t0 = now();
  pages.forEach((page, i) => page.setAttribute("data-raster-sheet", String(i)));
  const cloner = new DocumentCloner(context, d.body, { allowTaint: false, inlineImages: false, copyStyles: false });
  pages.forEach((page) => page.removeAttribute("data-raster-sheet"));
  const t1 = now();
  const p = cloner.toIFrame(d, bounds);
  const t2 = now();
  const cframe = await p;
  const t3 = now();
  const cdoc = cframe.contentDocument;
  const prep = (doc) => {
    normaliseCapturePresentation(doc, comp.pageSelector);
    prepareReportClone(doc, 186, authored);
  };
  prep(cdoc);
  const t4 = now();
  const metrics = new FontMetrics(cdoc);
  const t5 = now();
  const sheets = pages.map((page, index) => {
    const copy = cdoc.querySelector(`[data-raster-sheet="${index}"]`);
    if (!copy || copy.offsetWidth !== page.offsetWidth || copy.offsetHeight !== page.offsetHeight) throw new Error("dims");
    checkReportFrame(copy, page);
    return copy;
  });
  const t6 = now();
  clearInterval(tick);
  out.cloneMs = {
    ctor_sync_clone_tree: r(t1 - t0),
    toIFrame_call_sync_write_adopt: r(t2 - t1),
    toIFrame_await_load_fonts_images_onclone: r(t3 - t2),
    prepareClone: r(t4 - t3),
    fontMetrics: r(t5 - t4),
    sheets_dim_checks: r(t6 - t5),
    total: r(t6 - t0),
    blockedMs: r(blockedMs),
    maxBlockedGap: r(maxGap),
    sheets: sheets.length,
    cloneElements: cdoc.querySelectorAll("*").length,
  };
  // Where does the await go? Re-measure the three waits on the finished clone.
  const a0 = now();
  await cdoc.fonts.ready;
  const a1 = now();
  await Promise.all([...cdoc.images].map((i) => (i.complete ? null : new Promise((res) => { i.onload = i.onerror = res; }))));
  const a2 = now();
  out.cloneMs.refonts = r(a1 - a0);
  out.cloneMs.reimages = r(a2 - a1);
  out.cloneMs.cloneImgsIncomplete = [...cdoc.images].filter((i) => !i.complete).length;
  out.cloneMs.hostFontsReady = null;
  // Micro-benchmarks on the source document (style clean).
  const all = [...d.body.querySelectorAll("*")];
  const m0 = now();
  for (const el of all) { const st = win.getComputedStyle(el); void st.counterIncrement; void st.counterReset; }
  const m1 = now();
  for (const el of all) { const st = win.getComputedStyle(el, ":before"); void st.content; void st.display; }
  const m2 = now();
  for (const el of all) { const st = win.getComputedStyle(el, ":after"); void st.content; void st.display; }
  const m3 = now();
  for (const el of all) el.cloneNode(false);
  const m4 = now();
  let cssChars = 0;
  for (const st of d.querySelectorAll("style")) { const sh = st.sheet; if (sh && sh.cssRules) cssChars += [].slice.call(sh.cssRules, 0).reduce((c, rule) => c + rule.cssText, "").length; }
  const m5 = now();
  out.micro = { gcs_element: r(m1 - m0), gcs_before: r(m2 - m1), gcs_after: r(m3 - m2), node_clone: r(m4 - m3), style_clone: r(m5 - m4), cssChars };
  const svgEls = [...d.body.querySelectorAll("svg, svg *")];
  const htmlEls = all.filter((e) => !svgEls.includes(e));
  const copyAll = (els) => {
    const t = now();
    let props = 0;
    for (const el of els) {
      const st = win.getComputedStyle(el);
      const c = el.cloneNode(false);
      for (let i = st.length - 1; i >= 0; i--) { const p = st.item(i); c.style.setProperty(p, st.getPropertyValue(p)); props += 1; }
    }
    return { ms: r(now() - t), els: els.length, props };
  };
  out.micro.copy_svg = copyAll(svgEls);
  out.micro.copy_html_first200 = copyAll(htmlEls.slice(0, 200));
  frame.remove();
  cframe.remove();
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
      <pre id="probe-out" style={{ position: "fixed", top: 0, left: 0, zIndex: 99999, background: "#fff", color: "#000", fontSize: 11, padding: 8, maxWidth: "100vw", maxHeight: "100vh", overflow: "auto", whiteSpace: "pre-wrap" }}>
        {out ? JSON.stringify(out, null, 1) : status}
      </pre>
      <TmpGenerateClientReport reportIntent={{ exportPdf: false, updateReport: false, autoStore: false, regenerateIntent: false }} onStored={() => {}} />
    </div>
  );
}