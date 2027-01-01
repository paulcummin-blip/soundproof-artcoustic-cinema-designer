// BASS-UI-02: presentation only. Every point is an existing graph-series point.
import { formatSeatLabel, formatSeatPillLabel } from "@/components/utils/seatLabel";
import { formatSplDisplay } from "@/components/utils/splDisplayFormatter";

export const BASS_GRAPH_VIEWS = [
  { id: "p19", label: "Bass response" },
  { id: "p20", label: "Seat consistency" },
  { id: "p14", label: "Output capability" },
  { id: "p18", label: "Bass extension" },
];
const valid = s => Array.isArray(s?.data) && s.data.length > 0;
const finite = n => n != null && Number.isFinite(n);
const present = (s, label, color, strokeDasharray, strokeWidth = 2.5) =>
  ({ ...s, label, tooltipLabel: label, color, strokeDasharray, strokeWidth });
const metricText = d => d ? [d.grade, d.displayVariationText].filter(Boolean).join(" · ") + (d.displayFrequencyText ? " at " + d.displayFrequencyText : "") : "Unavailable";
export function resolveBassGraphView(metric) {
  return BASS_GRAPH_VIEWS.some(v => v.id === metric) ? metric : "p19";
}
export function bassGraphPositionLabel(ids, all) {
  if (all) return "All seats";
  if (!ids?.length || ids[0] === "rsp") return "RSP";
  if (ids.length > 1) return ids.map(formatSeatPillLabel).join(", ");
  return formatSeatLabel(ids[0]).replace(/\s*-\s*/g, " · ");
}
export function buildBassPresentation({ view, selectedSeatIds = [], allSeats = false,
  compare = false, series = [], rspSeries = [], markers = {}, p14 = {}, p14Headroom = null, p18PublishedLevel = null, p18PublishedExplanation = null }) {
  const metric = resolveBassGraphView(view);
  const selection = bassGraphPositionLabel(selectedSeatIds, allSeats);
  const realIds = selectedSeatIds.filter(id => id !== "rsp");
  const atRsp = !realIds.length;
  const single = !allSeats && realIds.length === 1;
  const rsp = rspSeries.find(s => s.id === "rsp-eq" && valid(s));
  const selected = series.filter(s => s.kind === "post-eq" && valid(s)
    && (atRsp ? s.id === "rsp-eq" : realIds.some(id => s.id === id + "-eq")));
  const target = rspSeries.find(s => s.kind === "house-curve" && valid(s));
  const maximum = rspSeries.find(s => s.kind === "maximum-spl" && valid(s));
  const plot = [];
  const summary = [];
  let marker = null;
  let description = "";
  let position = selection;
  const addTarget = () => { if (target) plot.push(present(target, "House target", "#82796d", "8 5", 2)); };
  const addRsp = (label, dash = null, color = "#23764e") => { if (rsp) plot.push(present(rsp, label, color, dash, 3)); };
  const addSelected = (label) => {
    for (const s of selected) {
      const name = atRsp ? "RSP" : single ? label : formatSeatPillLabel(s.id.replace(/-eq$/, ""));
      plot.push(present(s, name + " · after calibration", atRsp || single ? "#23764e" : s.color, null, atRsp || single ? 3 : 2));
    }
  };
  if (metric === "p19") {
    addTarget(); addSelected("Selected seat");
    if (compare) {
      const before = series.filter(s => s.kind === "raw" && valid(s)
        && (atRsp ? s.id === "rsp-raw" : realIds.some(id => s.id === id + "-raw")));
      for (const s of before) {
        const label = allSeats || realIds.length > 1 ? formatSeatPillLabel(s.id.replace(/-raw$/, "")) + " · before calibration" : "Before calibration";
        plot.push(present(s, label, single || atRsp ? "#343735" : s.color, "6 4", 2));
      }
      if (before.length < selected.length) summary.push("Before-calibration data is unavailable for some of the selected positions.");
    }
    if (!selected.length) summary.push("Predicted after-calibration response is unavailable for this position.");
    if (atRsp && finite(markers?.p19WorstFrequencyHz)) marker = { frequencyHz: markers.p19WorstFrequencyHz, label: "RSP limiting frequency" };
    description = "Compare the predicted bass response with the house target. The formal RP22 response assessment (P19) is at the reference listening position; individual curves show the predicted listening experience.";
  } else if (metric === "p20") {
    addRsp("RSP · after calibration (reference)", "8 5", "#506a85");
    if (!atRsp) addSelected("Selected seat");
    const selectedDisplay = single ? markers?.p20SelectedSeatDisplay : null;
    const worst = markers?.p20WorstDisplay;
    if (single) {
      summary.push("Selected seat: " + metricText(selectedDisplay));
      if (finite(selectedDisplay?.limitingFrequencyHz)) marker = { frequencyHz: selectedDisplay.limitingFrequencyHz, label: "Selected seat · limiting frequency" };
      if (!selected.length) summary.push("Selected seat response is unavailable.");
    }
    if (worst) {
      summary.push("Official project result: " + worst.seatPillLabel + " · " + metricText(worst));
      if (!single && finite(worst.limitingFrequencyHz) && (allSeats || realIds.includes(worst.seatId))) marker = { frequencyHz: worst.limitingFrequencyHz, label: "Project worst · limiting frequency" };
    } else summary.push("Project-wide seat consistency is unavailable.");
    if (atRsp) summary.push("Choose an individual seat or All seats to compare with the reference.");
    description = "Seat consistency (P20) compares each calibrated seat with the calibrated RSP. A localised difference can determine the grade without describing the entire bass response. All seats share the same calibration.";
  } else if (metric === "p14") {
    position = "RSP · system capability";
    addTarget(); addRsp("RSP · after calibration");
    if (maximum) plot.push(present(maximum, "Usable in-room maximum", "#B45309", "3 4", 2.5));
    if (finite(p14.targetDb)) summary.push("Required output: " + formatSplDisplay(p14.targetDb) + " (integrated)");
    if (finite(p14.availableCapability)) summary.push("Available capability: " + formatSplDisplay(p14.availableCapability) + " (integrated)");
    if (p14Headroom) summary.push(p14Headroom);
    if (!maximum) summary.push("Maximum output curve unavailable.");
    description = "Compare available system output with the predicted response and house target. The P14 output requirement is an integrated C-weighted level, not an SPL threshold at each frequency.";
  } else {
    position = "RSP · system extension";
    addTarget(); addRsp("RSP · after calibration");
    if (maximum) plot.push(present(maximum, "Usable in-room maximum", "#B45309", "3 4", 2.5));
    const p18 = p18PublishedExplanation || markers?.p18Explanation;
    if (finite(markers?.p18FrequencyHz)) {
      summary.push("Achieved extension: " + Math.floor(markers.p18FrequencyHz) + " Hz");
      marker = { frequencyHz: markers.p18FrequencyHz, label: "Achieved extension" };
    } else summary.push("Qualified bass extension unavailable.");
    if (p18PublishedLevel) summary.push("RP22 level: " + p18PublishedLevel);
    if (finite(p18?.selectedP14TargetDb)) summary.push("Assessed at " + formatSplDisplay(p18.selectedP14TargetDb) + " output target");
    else summary.push("Assessed output target not recorded in this result.");
    if (p18?.limitingStatement) summary.push(p18.limitingStatement);
    if (markers?.p18Bounded) summary.push("Exact crossing is below the valid calculated range.");
    description = "Bass extension (P18) is the qualified low-frequency result at its assessed output level. Both the room response and available product capability matter; the curves provide context, not a new extension calculation.";
  }
  return { metric, position, series: plot, summary, marker, description };
}
// Common minimum axis per equivalent view; extend only to avoid clipping any
// authoritative curve. Round bounds outward; never shift or resample points.
export function bassPresentationDomain(series, base = [72, 138], xDomain = [15, 200]) {
  let min = base[0], max = base[1];
  for (const s of series || []) for (const p of s.data || []) {
    if (!finite(p.spl) || p.frequency < xDomain[0] || p.frequency > xDomain[1]) continue;
    min = Math.min(min, p.spl); max = Math.max(max, p.spl);
  }
  return [6 * Math.floor(min / 6), 6 * Math.ceil(max / 6)];
}

