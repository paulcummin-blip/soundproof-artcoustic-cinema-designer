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
import { measurePageContent, clippedPages, overflowDirection } from "@/components/library/reportPageIntegrity";

// TEMPORARY REPORT-05B.1 probe. Read-only: mounts the saved report WITHOUT storing it, then runs
// the capture's own layout steps and measures every page. Deleted after the investigation.
const MM = 96 / 25.4;
const mm = (v) => Math.round((v / MM) * 10) / 10;

async function probe(setOut) {
  const comp = ISSUED_DOCUMENT_COMPOSITION.project;
  const snap = snapshotIssuedComposition("project");
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;left:-20000px;top:0;width:186mm;height:4000px;border:0;background:#fff;";
  document.body.appendChild(frame);
  const d = frame.contentDocument;
  d.open();
  const noFont = new URLSearchParams(window.location.search).get("nofont") === "1";
  const styles = noFont
    ? snap.styles.replace(/@import[^;]*;/gi, "").replace(/@font-face\s*\{[^}]*\}/gi, "")
    : snap.styles + "\n" + reportFontCSS;
  d.write(captureDocumentHtml({ nodeHtml: snap.nodeHtml, bodyClass: comp.bodyClass, styles }));
  d.close();
  const win = frame.contentWindow;
  await new Promise((r) => (d.readyState === "complete" ? r() : win.addEventListener("load", r, { once: true })));
  setReportPaper(d, 186);
  await d.fonts.ready;
  await Promise.all([...new Set([...d.querySelectorAll("p,td,th,h1,h2,h3,span,div")].slice(0, 400).map((n) => win.getComputedStyle(n).fontFamily))].map((f) => d.fonts.load(`16px ${f}`).catch(() => null)));
  await d.fonts.ready;
  normaliseCapturePresentation(d, comp.pageSelector);
  centreCapturedRp22Labels(d);
  await inlineSvgCaptureImages(d, new AbortController().signal, { includeHtmlImages: true });
  applyPrintHeaderLogoSizing(d);
  if (new URLSearchParams(window.location.search).get("scroll") === "1") {
    const sb = d.createElement("style");
    sb.textContent = "html::-webkit-scrollbar,body::-webkit-scrollbar{width:15px;height:15px;display:block}html::-webkit-scrollbar-thumb{background:#888}";
    d.head.appendChild(sb);
    await new Promise((r) => setTimeout(r, 300));
  }
  const push = new URLSearchParams(window.location.search).get("push");
  if (push) {
    const ps = d.createElement("style");
    ps.textContent = `.client-report-page [data-print-flow] > :last-child{margin-top:${push}mm !important}`;
    d.head.appendChild(ps);
  }
  const shrink = new URLSearchParams(window.location.search).get("shrink");
  if (shrink) {
    const st = d.createElement("style");
    st.textContent = `.client-report-page{height:${shrink}mm !important;min-height:0 !important;max-height:none !important}`;
    d.head.appendChild(st);
  }
  const composer = resolvePageComposer(comp.pageComposer);
  if (composer) await composer(d, { contentHeightMm: 273 });
  const cands = [...d.querySelectorAll(comp.pageSelector)];
  const pages = cands.filter((e) => !cands.some((o) => o !== e && o.contains(e)) && e.getBoundingClientRect().width > 1);
  const measured = pages.map((p) => measurePageContent(p));
  const clipped = clippedPages(measured);
  const detail = [];
  for (const c of clipped) {
    const page = pages[c.page - 1];
    const edge = page.getBoundingClientRect();
    const hits = [];
    for (const el of page.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right - edge.right > 0.5 || r.bottom - edge.bottom > 0.5) {
        const cs = win.getComputedStyle(el);
        hits.push({
          tag: el.tagName.toLowerCase(), cls: String(el.className?.baseVal ?? el.className).slice(0, 70),
          over_right_mm: mm(r.right - edge.right), over_bottom_mm: mm(r.bottom - edge.bottom),
          w_mm: mm(r.width), left_mm: mm(r.left - edge.left),
          sw: el.scrollWidth, cw: el.clientWidth, ws: cs.whiteSpace, ov: cs.overflowX, disp: cs.display, font: cs.fontFamily.slice(0, 40),
          txt: (el.childElementCount === 0 ? (el.textContent || "").trim().slice(0, 30) : ""),
          parent: `${el.parentElement?.tagName.toLowerCase()}.${String(el.parentElement?.className?.baseVal ?? el.parentElement?.className).slice(0, 50)}`,
        });
      }
    }
    detail.push({ page: c.page, direction: overflowDirection(c), m: c, cls: String(page.className).slice(0, 80), hits: hits.slice(0, 12) });
  }
  const margins = pages.slice(0, 10).map((page, i) => {
    const edge = page.getBoundingClientRect();
    let best = null;
    for (const el of page.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (el.childElementCount > 0 && ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const gap = mm(edge.right - r.right);
      if (r.width > edge.width * 0.9) continue;
      if (best === null || gap < best.gap) best = { gap, tag: el.tagName.toLowerCase(), cls: String(el.className?.baseVal ?? el.className).slice(0, 60), parent: String(el.parentElement?.className?.baseVal ?? el.parentElement?.className).slice(0, 60), txt: (el.textContent || "").trim().slice(0, 24) };
    }
    return { page: i + 1, cls: String(page.className).slice(0, 70), tightestRightGapMm: best };
  });
  const p4 = pages[3];
  const e4 = p4.getBoundingClientRect();
  const page4 = [...p4.querySelectorAll("*")].map((el) => {
    const r = el.getBoundingClientRect();
    const cs = win.getComputedStyle(el);
    return { tag: el.tagName.toLowerCase(), cls: String(el.className?.baseVal ?? el.className).slice(0, 50), gap: mm(e4.right - r.right), w: mm(r.width), left: mm(r.left - e4.left), sw: el.scrollWidth, cw: el.clientWidth, ws: cs.whiteSpace, disp: cs.display, txt: el.childElementCount === 0 ? (el.textContent || "").trim().slice(0, 22) : "" };
  }).filter((x) => x.w > 0 && (x.gap < -0.2 || x.sw > x.cw + 1)).sort((a, b) => a.gap - b.gap).slice(0, 25).map((x) => JSON.stringify(x));
  const rightHits = clipped.map((c) => `p${c.page} ${overflowDirection(c)} v=${c.overflowMm} h=${c.overflowRightMm} el=${c.element}/${c.rightElement} blk=${c.block}/${c.rightBlock} edge=${c.rightEdgeMm}/${c.frameWidthMm}`);
  const aboutFrame = [...pages].reverse().find((p) => p.querySelector(".about-sound-proof-copy"));
  const aboutCopy = aboutFrame?.querySelector(".about-sound-proof-copy");
  const aboutInfo = aboutCopy ? { copyH: mm(aboutCopy.getBoundingClientRect().height), top: mm(aboutCopy.getBoundingClientRect().top - aboutFrame.getBoundingClientRect().top), ps: aboutCopy.querySelectorAll("p").length, fs: win.getComputedStyle(aboutCopy.querySelector("p")).fontSize, lh: win.getComputedStyle(aboutCopy.querySelector("p")).lineHeight, frameH: mm(aboutFrame.getBoundingClientRect().height), idx: pages.indexOf(aboutFrame) + 1, ofs: win.getComputedStyle(aboutFrame).overflow, cls: aboutFrame.className.slice(0, 60) } : null;
  const svgInfo = [...p4.querySelectorAll("svg *")].map((el) => { const r = el.getBoundingClientRect(); return JSON.stringify({ t: el.tagName, gap: mm(e4.right - r.right), l: mm(r.left - e4.left), x: (el.textContent || "").trim().slice(0, 18) }); }).filter((s) => { const o = JSON.parse(s); return o.gap < 0.3 || o.l < -0.3; }).slice(0, 25);
  frame.remove();
  setOut({ svgInfo, aboutInfo, noFont, loaded: [...d.fonts].filter((f) => f.status === "loaded").map((f) => f.family).join(","), rightHits, page4, p4svg: [...p4.querySelectorAll("svg *")].map((el) => { const r = el.getBoundingClientRect(); return { t: el.tagName, gap: mm(e4.right - r.right), l: mm(r.left - e4.left), x: (el.textContent || "").trim().slice(0, 18) }; }).filter((x) => x.gap < 0.5 || x.l < -0.5).slice(0, 25).map((x) => JSON.stringify(x)), pages: pages.length, clippedCount: clipped.length, summary: clipped.map((c) => ({ page: c.page, dir: overflowDirection(c), v: c.overflowMm, h: c.overflowRightMm, el: c.element, rel: c.rightElement, blk: c.block, rblk: c.rightBlock })), detail,
    fonts: [...d.fonts].filter((f) => f.status === "loaded").map((f) => f.family).slice(0, 8) });
}

export default function TmpReport05b1Probe() {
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