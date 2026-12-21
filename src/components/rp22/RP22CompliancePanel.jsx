// components/rp22/RP22CompliancePanel.jsx
import React from "react";
import ActiveLength from "@/components/units/ActiveLength";
import { computeScreenMetrics } from "@/components/utils/screenMetrics";
import { firstStatedPrimitive, renderPrimitive } from "@/components/utils/renderSafe";
import RP22GradingPill from "@/components/ui/RP22GradingPill";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { RP22_PRESENTATION_PARAMETERS } from "@/components/utils/rp22ParameterPresentation";
import BassRp22ParameterTooltip from "@/components/room/bass/BassRp22ParameterTooltip";
import { resolveParamThresholds, resolveP12P13DualLevels } from "@/components/report/technical/roomParameterLevelAuthority";
import ComplianceParameterMatrix from "@/components/rp22/ComplianceParameterMatrix";
import P17SeatEvidencePanel from "@/components/rp22/P17SeatEvidencePanel";
import P17SpeakerBreakdownTable from "@/components/rp22/P17SpeakerBreakdownTable";
import { getOfficialRp22Title } from "@/components/utils/rp22OfficialTitles";
import P15P21AssumptionControl from "@/components/report/P15P21AssumptionControl";
import { useEngineeringMode } from "@/components/state/useEngineeringMode";
import {
  NO_OVERHEAD_LAYER_REASON,
  isOverheadOnlyParameter,
} from "@/components/utils/rp22/overheadLayerAuthority";

/* ---------- Helpers */

// Horizontal FOV → distance (m)
function distanceForFov(widthM, fovDeg) {
  const r = (fovDeg * Math.PI) / 180;
  return (widthM / 2) / Math.tan(r / 2);
}

// Compare achieved value against thresholds
function levelFor(value, t) {
  if (!t) return 0;

  // '=' exact-match mode (strings like "Yes"/"No" or numeric 0)
  if (t.direction === "=") {
    if (value == null) return 0;
    const v = String(value).toLowerCase();
    if (String(t.L4 ?? "").toLowerCase() === v) return 4;
    if (String(t.L3 ?? "").toLowerCase() === v) return 3;
    if (String(t.L2 ?? "").toLowerCase() === v) return 2;
    if (String(t.L1 ?? "").toLowerCase() === v) return 1;
    return 0;
  }

  // '<=' or '>=' numeric comparison
  const pass = (k) => {
    const trg = t[k];
    if (trg == null || value == null || Number.isNaN(Number(value))) return false;
    const v = Number(value);
    const n = Number(trg);
    return t.direction === "<=" ? v <= n : v >= n;
  };

  if (pass("L4")) return 4;
  if (pass("L3")) return 3;
  if (pass("L2")) return 2;
  if (pass("L1")) return 1;
  return 0;
}

const levelText = (lvl) => {
  const str = String(lvl).toUpperCase();
  if (str === "L4" || lvl === 4) return "L4";
  if (str === "L3" || lvl === 3) return "L3";
  if (str === "L2" || lvl === 2) return "L2";
  if (str === "L1" || lvl === 1) return "L1";
  if (str === "FAIL" || lvl === 0) return "Fail";
  return str; // Return as-is for "—", "N/A", etc.
};

// Format inequality symbols for display (proper Unicode glyphs)
const fmtIneq = (dir) => {
  if (dir === ">=") return "≥";
  if (dir === "<=") return "≤";
  if (dir === ">") return ">";
  if (dir === "<") return "<";
  if (dir === "=") return "=";
  return String(dir || "");
};

const pillStyle = (lvl) => {
  const base = {
    border: "1px solid #C1B6AD",
    borderRadius: "9999px",
    padding: "2px 8px",
    fontSize: 12,
    fontWeight: 600,
    display: "inline-flex",
    alignItems: "center",
    lineHeight: 1,
  };
  
  // Handle string levels ("L4", "L3", "L2", "L1", "FAIL", "N/A", "—")
  const lvlStr = String(lvl).toUpperCase();
  if (lvlStr === "L4" || lvl === 4) return { ...base, background: "#F6F3EE", color: "#213428" };
  if (lvlStr === "L3" || lvl === 3) return { ...base, background: "#E9ECEF", color: "#3E4349" };
  if (lvlStr === "L2" || lvl === 2) return { ...base, background: "#EFEAE4", color: "#625143" };
  if (lvlStr === "L1" || lvl === 1) return { ...base, background: "#FBE9E7", color: "#A7302F" };
  if (lvlStr === "FAIL" || lvl === 0) return { ...base, background: "#FBE9E7", color: "#A7302F" };
  if (lvlStr === "N/A" || lvlStr === "—" || lvlStr === "-" || lvlStr === "NO DATA") return { ...base, background: "#F0F0F0", color: "#999" };
  
  return { ...base, background: "#FBE9E7", color: "#A7302F" }; // Default to fail/L1
};

const chip = {
  background: "#F6F3EE",
  border: "1px solid #C1B6AD",
  color: "#1B1A1A",
  padding: "2px 8px",
  borderRadius: 9999,
  fontSize: 12,
  fontWeight: 600,
  fontVariantNumeric: "tabular-nums",
};

const getMetricDisplayState = (metric) => {
  if (!metric || typeof metric !== "object") return { text: "Not Calculated", level: "—" };

  const hasRealValue = Object.keys(metric).some((key) => (
    key !== 'formatted' &&
    key !== 'level' &&
    key !== 'hudLabel' &&
    key !== 'notes' &&
    key !== 'debug' &&
    key !== 'details' &&
    key !== 'perSpeaker' &&
    key !== 'worstRole' &&
    key !== 'worstAngleDeg' &&
    key !== 'worstLossDb' &&
    key !== 'worstLossLabel' &&
    key !== 'worstGroup' &&
    key !== 'p17HasNaAngles' &&
    metric[key] != null
  ));

  const formatted = metric.formatted;
  const level = metric.level;

  if (formatted === '—') return { text: hasRealValue ? 'Not Calculated' : 'N/A', level };
  if (formatted === 'Not Calculated' && !hasRealValue && (level === '—' || level == null)) return { text: 'N/A', level };
  if (formatted) return { text: formatted, level };
  if (metric.hudLabel) return { text: metric.hudLabel, level };

  return { text: hasRealValue ? 'Not Calculated' : 'N/A', level };
};

// Small tokens
const card  = { border: "1px solid #DCDBD6", background: "#fff", borderRadius: 8 };
const head  = { padding: "12px 12px 0 12px" };
const title = { fontSize: 14, fontWeight: 700, color: "#1B1A1A" };
const sub   = { fontSize: 12, color: "#625143", marginTop: 4 };
const body  = { padding: "8px 12px 12px 12px" };
const row   = { display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 };
/* Compact gap between the seat pills of a row and between the rows themselves. */
const SEAT_ROW_GAP = 6;
const keyTx = { fontSize: 12, color: "#3E4349" };

const buildP16DebugText = (metric) => {
  const perSpeaker = metric?.debug?.perSpeaker;
  if (!perSpeaker || Object.keys(perSpeaker).length === 0) return "";
  return Object.entries(perSpeaker).map(([role, sp]) => {
    const isWorst = role === String(metric.debug?.worst?.role);
    const seatAz = Number.isFinite(sp?.seatAzDeg) ? sp.seatAzDeg.toFixed(1) : '—';
    const aim = Number.isFinite(sp?.aimDegRaw) ? sp.aimDegRaw.toFixed(1) : '—';
    const offAxis = Number.isFinite(sp?.offAxisRaw) ? sp.offAxisRaw.toFixed(1) : '—';
    const angle = Number.isFinite(sp?.angleDeg) ? sp.angleDeg : '—';
    const seat = Number.isFinite(sp?.continuousLossAtSeat) ? sp.continuousLossAtSeat.toFixed(2) : '—';
    const rsp = Number.isFinite(sp?.continuousLossAtRsp) ? sp.continuousLossAtRsp.toFixed(2) : '—';
    const delta = Number.isFinite(sp?.normalizedDelta) ? sp.normalizedDelta.toFixed(1) : '—';
    return `${isWorst ? '[worst] ' : ''}${role} seatAz=${seatAz} aim=${aim} offAxis=${offAxis} angle=${angle} | seat ${seat} dB | rsp ${rsp} dB | delta ${delta} dB`;
  }).join('\n');
};

/**
 * Readable P17 tooltip identity: one line naming how many speakers were evaluated at
 * the seat and which one limits it. The raw comma-joined debug string is no longer
 * rendered — the same evidence is shown as a table (P17SpeakerBreakdownTable).
 */
const buildP17DebugSummary = (metric) => {
  const list = Array.isArray(metric?.perSpeaker) ? metric.perSpeaker : [];
  if (!list.length) return "";
  const worst = metric?.worstRole
    ? `${metric.worstRole}${Number.isFinite(metric?.worstLossDb) ? ` ${Math.round(Number(metric.worstLossDb))} dB` : ""}`
    : null;
  return `${list.length} speaker${list.length === 1 ? "" : "s"} evaluated at this seat${worst ? ` · worst ${worst}` : ""}`;
};

/** The seat's evaluated speakers, worst delta first, for the readable tooltip table. */
const buildP17SpeakerRows = (metric) => (Array.isArray(metric?.perSpeaker) ? metric.perSpeaker : [])
  .map((entry) => ({
    role: entry?.role ?? null,
    model: entry?.model ?? null,
    angleDeg: Number.isFinite(entry?.angleDeg)
      ? entry.angleDeg
      : (Number.isFinite(entry?.rawAngleDeg) ? entry.rawAngleDeg : null),
    rspAngleDeg: Number.isFinite(entry?.rspAngleDeg) ? entry.rspAngleDeg : null,
    lossDb: Number.isFinite(entry?.lossDb) ? entry.lossDb : null,
    beyondLimit: entry?.isBeyondNonLcrLimit === true,
  }))
  .sort((a, b) => (b.lossDb ?? -1) - (a.lossDb ?? -1));

const getMetricDebugText = (paramId, metric) => {
  if (!metric) return "";
  if (paramId === 9) return metric?.debugText || "";
  if (paramId === 16) return buildP16DebugText(metric);
  if (paramId === 17) return buildP17DebugSummary(metric);
  return "";
};

/* ---------- Canonical RP22 Parameters (FULL, with scope) ---------- */
const RP22_PARAMS = RP22_PRESENTATION_PARAMETERS;

/* ---------- Panel ---------- */

export default function RP22CompliancePanel({
  engineeringSummary = null,
  screen,
  seatingPositions,
  assumedP15Level,
  assumedP21Level,
  onAssumedP15Change = null,
  onAssumedP21Change = null,
}) {
  // P17's detailed engineering diagnostics (limiting speaker, per-speaker
  // off-axis working, estimated coverage windows, saved-version comparison) are
  // internal engineering evidence. They are reachable only from Engineering
  // Mode; ordinary dealer results show the published seat grades and description.
  const { engineeringMode } = useEngineeringMode();

  // Threshold presentation follows the same target basis published with the
  // authoritative engineering result; this panel never resolves modes locally.
  const p12Mode = engineeringSummary?.roomResultsByParameter?.[12]?.targetBasis || "minimum";
  const p13Mode = engineeringSummary?.roomResultsByParameter?.[13]?.targetBasis || "minimum";
  const p14Mode = engineeringSummary?.roomResultsByParameter?.[14]?.targetBasis || "minimum";
  // P18 thresholds are basis-aware: the same p18ThresholdsForBasis authority the
  // engine grades with. Omitting this mode would present the Minimum row for a
  // Recommended-basis design.
  const p18Mode = engineeringSummary?.roomResultsByParameter?.[18]?.targetBasis || "minimum";

  // RP23 range (50–65°)
  const rp23 = React.useMemo(() => {
    const { viewWm } = computeScreenMetrics(
      screen?.visibleWidthInches || 100,
      screen?.aspectRatio || "16:9"
    );
    const d50 = distanceForFov(viewWm, 50);
    const d65 = distanceForFov(viewWm, 65);
    return {
      viewWm,
      dMin: Math.min(d50, d65),
      dMax: Math.max(d50, d65),
      size: screen?.visibleWidthInches || 100,
      ar: screen?.aspectRatio || "16:9",
    };
  }, [screen]);

  // --- Canonical engineering publication reads ---
  const seats = Array.isArray(seatingPositions) ? seatingPositions : [];
  const reportCounts = engineeringSummary?.project?.reportCounts || {};
  const projectParameterSummaries = engineeringSummary?.parameterSummaries?.project || {};
  const lockedSeatId = engineeringSummary?.primary?.seatIds?.[0]
    ?? engineeringSummary?.project?.seatIds?.[0]
    ?? null;
  const reportSource = lockedSeatId ? `seat:${lockedSeatId}` : "room";

  const resolveSeatMetric = React.useCallback((seatId, paramKey) => (
    engineeringSummary?.seatHudById?.[seatId]?.rp22?.[paramKey] || null
  ), [engineeringSummary]);

  /**
   * Seat-scoped results as one compact centred row per seating row.
   *
   * The rows are centred on a shared centre line so the seating pattern reads at
   * a glance — a four-seat row sits centred above a five-seat row. Seat order and
   * the level each seat was graded at are presentation inputs only: nothing is
   * re-ordered, re-graded or dropped, and a seat with no result keeps its
   * placeholder pill.
   */
  const renderSeatPillGridForParam = (pId) => {
    const rows = reportCounts.seatResultRowsByParameter?.[`p${Number(pId)}`] || [];
    if (!rows.length) return null;
    return (
      <div style={{ display: "grid", gap: SEAT_ROW_GAP }}>
        {rows.map((rowObj) => (
          <div
            key={`row-${rowObj.row}`}
            style={{
              display: "flex",
              flexWrap: "nowrap",
              justifyContent: "center",
              alignItems: "center",
              gap: SEAT_ROW_GAP,
            }}
          >
            {(rowObj.seats || []).map((seat) => (
              <span
                key={seat.seatId}
                title={`${seat.seatId || ""}  Row ${seat.row} Seat ${seat.column}${seat.isPrimary ? " (RSP)" : ""}`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flex: "0 0 auto",
                  boxShadow: seat.isPrimary ? "0 0 0 2px rgba(33,52,40,0.10)" : "none",
                  borderRadius: 6,
                }}
              >
                <RP22GradingPill level={seat.level || "—"} />
              </span>
            ))}
          </div>
        ))}
      </div>
    );
  };

  const getHudLevelForParam = React.useCallback((param) => {
    const pid = Number(param?.id);
    const key = `p${pid}`;
    const roomResult = engineeringSummary?.roomResultsByParameter?.[pid] || null;
    if (roomResult) return roomResult.level || projectParameterSummaries[key]?.level || "—";
    const selectedSeat = (reportCounts.seatResultsByParameter?.[key] || [])
      .find((seat) => String(seat.seatId) === String(lockedSeatId));
    return selectedSeat?.level || projectParameterSummaries[key]?.level || "—";
  }, [engineeringSummary, projectParameterSummaries, reportCounts, lockedSeatId]);

  const getHudValueForParam = React.useCallback((param) => {
    const pid = Number(param?.id);
    const key = `p${pid}`;
    const roomResult = engineeringSummary?.roomResultsByParameter?.[pid] || null;
    if (roomResult) {
      return firstStatedPrimitive([roomResult.formatted, roomResult.hudLabel, roomResult.value], "—");
    }
    if (pid === 19) {
      return engineeringSummary?.p19SeatAuthority?.project?.coverageSummary
        ?? engineeringSummary?.project?.coverage?.sentence
        ?? "NOT CALCULATED";
    }
    const selectedSeat = (reportCounts.seatResultsByParameter?.[key] || [])
      .find((seat) => String(seat.seatId) === String(lockedSeatId));
    return firstStatedPrimitive([selectedSeat?.valueFormatted, selectedSeat?.value], "Seat results");
  }, [engineeringSummary, reportCounts, lockedSeatId]);

  // Full per-parameter detail card (title, description, achieved, scope, thresholds,
  // per-seat pills, notes, debug). Rendered only when a matrix row is expanded.
  // Lifted verbatim from the previous always-on card stack — no logic changed.
  const renderParamDetailCard = (p) => {
    const lvl = getHudLevelForParam(p);
    const achievedValue = getHudValueForParam(p);
    const isSeatScope = String(p.scope || "").toLowerCase() === "seat";
    const resolvedParam = (p.id === 12 || p.id === 13 || p.id === 14)
      ? { ...p, thresholds: resolveParamThresholds(p, p12Mode, p13Mode, p14Mode, p18Mode) }
      : p;
    const targetBasisNote =
      engineeringSummary?.roomResultsByParameter?.[p.id]?.targetBasisNote
      ?? engineeringSummary?.roomResultsByParameter?.[p.id]?.detail
      ?? null;
    const debugMetric = String(reportSource).startsWith("seat:")
      ? (() => {
          const seatId = String(reportSource).split(":")[1];
          return resolveSeatMetric(seatId, `p${p.id}`);
        })()
      : null;
    const debugText = engineeringMode ? getMetricDebugText(p.id, debugMetric) : "";

    // An overhead-only parameter (P9/P10) that this design does not have reads
    // N/A with its reason stated here — the designer never has to infer why.
    const presentationStatus =
      engineeringSummary?.project?.compliance?.byParameter?.[`p${p.id}`]?.presentationStatus || null;
    const showNotApplicableReason =
      presentationStatus === "not_applicable" && isOverheadOnlyParameter(p.id);

    return (
      <div key={p.id} style={card}>
        <div style={head}>
          <div style={{ ...title, display: "flex", alignItems: "center", gap: 6 }}>
            {[19, 20].includes(p.id) ? (
              <BassRp22ParameterTooltip parameterKey={`p${p.id}`}>
                <span className="cursor-help underline decoration-dotted underline-offset-2">P{p.id}</span>
              </BassRp22ParameterTooltip>
            ) : <span>{p.id}. {getOfficialRp22Title(p.id)}</span>}
            {debugText ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={`Debug info for parameter ${p.id}`}
                      style={{
                        border: "1px solid #C1B6AD",
                        background: "#F6F3EE",
                        color: "#625143",
                        borderRadius: 9999,
                        width: 18,
                        height: 18,
                        fontSize: 11,
                        fontWeight: 700,
                        lineHeight: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "help",
                        flex: "0 0 auto",
                      }}
                    >
                      i
                    </button>
                  </TooltipTrigger>
                  <TooltipContent
                    side="top"
                    align="start"
                    className="max-w-[420px] whitespace-pre-wrap break-words rounded-md border border-[#C1B6AD] bg-white px-3 py-2 text-[#1B1A1A] shadow-lg"
                  >
                    {p.id === 17 ? (
                      <div style={{ display: "grid", gap: 6 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#213428" }}>{debugText}</div>
                        <P17SpeakerBreakdownTable
                          speakers={buildP17SpeakerRows(debugMetric)}
                          worstRole={debugMetric?.worstRole || null}
                        />
                      </div>
                    ) : (
                      <div style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace", fontSize: 11, lineHeight: 1.5 }}>
                        {debugText}
                      </div>
                    )}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : null}
          </div>
          <div style={{ ...sub, display: "flex", gap: 8, alignItems: "center" }}>
            <span>{p.short}</span>
            <span style={{ marginLeft: "auto", fontSize: 11, color: "#3E4349" }}>
              SCOPE: <strong>{p.scope.toUpperCase()}</strong>
            </span>
          </div>
          {/* Achieved value line — Room-scoped only. Seat-scoped parameters show
              no aggregate/RSP result in the headline; per-seat results are below. */}
          <div style={{ fontSize: 11, color: "#1B1A1A", marginTop: 6, fontWeight: 600 }}>
            {isSeatScope ? (
              <span style={{ color: "#625143", fontStyle: "italic" }}>Per-seat evaluation — see individual seat results below</span>
            ) : (
              <>{(p.id === 15 || p.id === 21) ? "Assumed: " : "Achieved: "}<span style={{ color: "#213428" }}>{achievedValue}</span></>
            )}
          </div>
          {showNotApplicableReason && (
            <div style={{ fontSize: 11, color: "#8B7F76", marginTop: 4, fontStyle: "italic" }}>
              {debugMetric?.note || NO_OVERHEAD_LAYER_REASON}
            </div>
          )}
          {targetBasisNote && (
            <div style={{ fontSize: 10, color: "#9B8E82", marginTop: 4, fontStyle: "italic" }}>
              {targetBasisNote}
            </div>
          )}
        </div>

        <div style={body}>
          {/* For P15/P21 the L1–L4 selector below IS the level indicator —
              no duplicate Level pill row here. All other params show it. */}
          {!(p.id === 15 || p.id === 21) && (
          <div style={{ ...row, marginTop: 0 }}>
            {isSeatScope ? (
              /* SEAT scope: no overall pill. One centred row per seating row, so the
                 rows share a single centre line instead of trailing off to the right. */
              <div style={{ width: "100%" }}>
                <div style={{ fontSize: 12, color: "#625143", textAlign: "center" }}>
                  Per-seat levels
                </div>
                <div style={{ marginTop: 6 }}>
                  {renderSeatPillGridForParam(p.id)}
                </div>
              </div>
            ) : (
              /* ROOM scope: label and level pill on one line, exactly as before. */
              <>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: "#625143" }}>Level</span>
                </div>
                <RP22GradingPill level={lvl} />
              </>
            )}
          </div>
          )}

          {/* thresholds grid */}
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid #F0EFEA" }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                textAlign: "center",
                gap: 8,
              }}
            >
              {["L4", "L3", "L2", "L1"].map((k) => {
                const trg = resolvedParam.thresholds[k];
                const isEq = resolvedParam.thresholds.direction === "=";
                return (
                  <div key={k} style={{ fontSize: 11 }}>
                    <div style={{ fontWeight: 700, color: "#3E4349" }}>{k}</div>
                    <div
                      style={{
                        color: "#625143",
                        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
                      }}
                    >
                      {trg == null
                        ? "–"
                        : isEq
                        ? String(trg)
                        : `${fmtIneq(resolvedParam.thresholds.direction)} ${trg}${
                            resolvedParam.unit === "°"
                              ? "°"
                              : resolvedParam.unit === "Hz"
                              ? " Hz"
                              : resolvedParam.unit === "± dB" || resolvedParam.unit === "dB"
                              ? " dB"
                              : resolvedParam.unit === "dB SPL (C)"
                              ? " dBC"
                              : resolvedParam.unit === "m"
                              ? " m"
                              : ""
                          }`}
                    </div>
                  </div>
                );
              })}
            </div>
            </div>
            </div>
            {(p.id === 15 || p.id === 21) && (
            <P15P21AssumptionControl
            paramId={p.id}
            value={p.id === 15 ? assumedP15Level : assumedP21Level}
            onChange={p.id === 15 ? onAssumedP15Change : onAssumedP21Change}
            variant="screen"
            />
            )}
            </div>
            );
            };

            return (
    <div>
      {/* RP23 Screen Size Guide */}
      <div style={{ ...card, marginBottom: 12 }}>
        <div style={head}>
          <div style={title}>RP23 Screen Size Guide</div>
          <div style={sub}>
            {rp23.size}" {rp23.ar} — targeting 57.5° FOV
          </div>
        </div>
        <div style={body}>
          <div style={row}>
            <span style={keyTx}>Recommended distance from screen (50°–65°)</span>
            <span style={chip}>
              <ActiveLength m={rp23.dMin} /> – <ActiveLength m={rp23.dMax} />
            </span>
          </div>
          <div style={row}>
            <span style={keyTx}>Screen width</span>
            <span style={chip}><ActiveLength m={rp23.viewWm} /></span>
          </div>
        </div>
      </div>

      {/* RP22 Parameters (1–21) — compact matrix with expandable detail */}
      <ComplianceParameterMatrix
        parameters={RP22_PARAMS}
        getLevelForParam={getHudLevelForParam}
        getValueForParam={getHudValueForParam}
        renderDetailCard={renderParamDetailCard}
        seatCount={seats.length}
        summary={engineeringSummary?.project?.compliance || null}
      />

      {/* P17 engineering diagnostics — internal evidence only, reached from
          Engineering Mode. Read-only: no calculation, no writes. It never
          appears in the ordinary dealer interface or in any issued document. */}
      {engineeringMode && (
        <P17SeatEvidencePanel engineeringSummary={engineeringSummary} seats={seats} />
      )}
    </div>
  );
}