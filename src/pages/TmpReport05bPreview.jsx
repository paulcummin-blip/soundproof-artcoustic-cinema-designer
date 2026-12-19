import React, { useEffect, useRef, useState } from "react";
import TechnicalParameterPage from "@/components/report/technical/TechnicalParameterPage";
import TechnicalParameterCard from "@/components/report/technical/TechnicalParameterCard";
import TechnicalAsdrScorecard from "@/components/report/technical/TechnicalAsdrScorecard";
import { composeReportContinuations } from "@/components/library/reportContinuationComposer";
import { measurePageContent } from "@/components/library/reportPageIntegrity";

// TEMPORARY REPORT-05B rendered-page harness. Synthetic data, read-only. Deleted after verification.
const rowsOf = (n, perRow) => Array.from({ length: n }, (_, r) => ({
  row: r + 1,
  seats: Array.from({ length: perRow }, (_, c) => ({
    id: `seat-r${r + 1}-c${c + 1}`, level: ["L4", "L3", "L2"][(r + c) % 3], value: `${100 + r + c * 0.46} dB`, isPrimary: c === 1, indexInRow: c,
  })),
}));

const PARAMS = [
  { id: 4, short: "Screen channel level match across seats.", scope: "seat", cat: "Spatial Resolution", title: "P4 Screen channel match" },
  { id: 5, short: "Angular spacing of the surround channels.", scope: "seat", cat: "Spatial Resolution", title: "P5 Surround spacing" },
  { id: 6, short: "Overhead spacing.", scope: "seat", cat: "Spatial Resolution", title: "P6 Overhead spacing" },
  { id: 9, short: "Overhead angle.", scope: "seat", cat: "Dynamic Range", title: "P9 Overhead angle" },
  { id: 10, short: "Level match.", scope: "seat", cat: "Dynamic Range", title: "P10 Level match" },
  { id: 12, short: "Screen channel dynamic capability.", scope: "room", cat: "Dynamic Range", title: "P12 Capability" },
];

const card = (p, rowsCount, perRow, variant) => (
  <div key={p.id}>
    <TechnicalParameterCard
      param={{ id: p.id, short: p.short, scope: p.scope, thresholds: [] }}
      achievedValue="105.4 dB"
      lvl="L3"
      category={p.cat}
      humanTitle={p.title}
      seatGridData={p.scope === "seat" ? rowsOf(rowsCount, perRow) : null}
      targetBasisNote="Minimum"
      variant={variant}
    />
  </div>
);

const frameStyle = { width: "210mm", height: "272mm", overflow: "hidden", background: "#F1F0EE", boxSizing: "border-box", padding: "0.8mm 2.5mm 0", marginBottom: 8, outline: "1px solid #c00", position: "relative" };

function scorecardSummary(rows, perRow) {
  const seatCountsByRow = Array.from({ length: rows }, (_, r) => ({
    rowNum: r + 1,
    seats: Array.from({ length: perRow }, (_, c) => ({ seatId: `seat-r${r + 1}-c${c + 1}` })),
  }));
  const ids = seatCountsByRow.flatMap((row) => row.seats.map((s) => s.seatId));
  return {
    primary: { categories: [] }, secondary: null, project: { reportCounts: { seatCountsByRow, seatParameterCount: 9, seatCalculatedParamCount: 9, seatsEvaluated: ids.length } },
    designRating: { seatDesignRatings: Object.fromEntries(ids.map((i) => [i, { status: "ASSESSED" }])), seatDesignPerformanceIndexById: Object.fromEntries(ids.map((i) => [i, 72])) },
  };
}

export default function TmpReport05bPreview() {
  const ref = useRef(null);
  const [report, setReport] = useState(null);
  const rows = Number(new URLSearchParams(window.location.search).get("rows") || 9);
  const seats = Number(new URLSearchParams(window.location.search).get("seats") || 6);

  useEffect(() => {
    const t = setTimeout(() => {
      const root = ref.current;
      const before = root.querySelectorAll(".tech-param-card").length;
      const created = composeReportContinuations(root);
      const frames = Array.from(root.querySelectorAll(".tech-param-page, .report-page-block--summary"));
      const pages = frames.map((frame, index) => {
        const m = measurePageContent(frame);
        return {
          page: index + 1,
          kind: frame.classList.contains("tech-param-page") ? "parameters" : "scorecard",
          continuation: frame.getAttribute("data-report-continuation") === "true",
          banners: Array.from(frame.querySelectorAll(".tech-param-category-banner")).map((b) => b.textContent.replace(/\s+/g, " ").trim()),
          cards: Array.from(frame.querySelectorAll(".tech-param-card h3, .tech-param-card [data-card-title]")).length || frame.querySelectorAll(".tech-param-card").length,
          heading: frame.querySelector("[data-print-heading-title]")?.textContent || null,
          rowsShown: Array.from(frame.querySelectorAll("[data-print-group='asdr-seat-rows']")).length,
          seatHeading: !!Array.from(frame.querySelectorAll("span")).find((s) => /BY SEAT/.test(s.textContent)),
          overflowMm: m.overflowMm,
        };
      });
      setReport({ created, cardsBefore: before, cardsAfter: root.querySelectorAll(".tech-param-card").length, pages, ids: Array.from(root.querySelectorAll(".tech-param-card")).map((c) => c.textContent.slice(0, 30)) });
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="p-4 bg-neutral-300">
      <pre id="report" style={{ fontSize: 11, background: "#fff", padding: 8, whiteSpace: "pre-wrap" }}>{report ? `continuation pages created: ${report.created} | cards before ${report.cardsBefore} / after ${report.cardsAfter}\n` + report.pages.map((p) => `p${p.page} ${p.kind}${p.continuation ? " (continued)" : ""} | banners: ${p.banners.join(" / ") || "-"} | cards ${p.cards} | heading: ${p.heading || "-"} | seatRows ${p.rowsShown}${p.seatHeading ? " +seat heading" : ""} | overflow ${p.overflowMm} mm`).join("\n") : "measuring…"}</pre>
      <div ref={ref} className="rp22-report">
        {[PARAMS.slice(0, 3), PARAMS.slice(3, 6)].map((page, pageIdx) => (
          <div key={pageIdx} className="tech-param-page report-page-block" style={{ ...frameStyle }} data-report-block={`rp22-parameters-${page[0].id}`} data-report-page-start="true">
            <div className="tech-param-segment" style={{ display: "flex", flexDirection: "column", gap: "0.8mm" }}>
              <div className="tech-param-category-banner" style={{ background: "#213428", color: "#fff", padding: "0.7mm 3.5mm", fontWeight: 700, fontSize: "12pt" }}>{page[0].cat.toUpperCase()}</div>
              <div className="tech-param-page__cards" style={{ display: "flex", flexDirection: "column", gap: "2mm" }}>
                {page.map((p) => card(p, rows, seats, "print"))}
              </div>
            </div>
          </div>
        ))}
        <div className="report-page-block report-page-block--summary" data-report-block="asdr-scorecard" style={frameStyle}>
          <TechnicalAsdrScorecard roomDesignRating={{}} showDesignRating engineeringSummary={scorecardSummary(rows, seats)} rspSeatId="seat-r2-c2" />
        </div>
      </div>
    </div>
  );
}