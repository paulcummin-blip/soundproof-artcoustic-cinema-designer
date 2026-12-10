// seatingAlternativeCopy.js
// ---------------------------------------------------------------------------
// ADI Stage D — turns one saved seating alternative into short, plain lines.
// Presentation only: it reads the run's saved evidence, calculates nothing and
// applies no threshold. Lengths follow the project's measurement unit.
// ---------------------------------------------------------------------------

import { formatLength } from "@/components/utils/measurementUnits";
import { deviationText, levelText, p14DbText, p18HzText, frequencyText } from "./optimiserWholeNumberDb.js";

/** A seat must improve by a whole decibel to be named as improved. */
const NAMED_SEAT_GAIN_DB = 1;

const finite = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

function arrow(before, after) {
  return before && after ? `${before} → ${after}` : null;
}

function withLevels(text, from, to) {
  const lf = levelText(from);
  const lt = levelText(to);
  return text && lf && lt ? `${text} · ${lf} → ${lt}` : text;
}

function seatNames(seats) {
  const ids = seats.map((s) => s.seatId).filter((id) => id != null && id !== "");
  if (!ids.length) return `${seats.length}`;
  return ids.length > 4 ? `${ids.slice(0, 4).join(", ")} and ${ids.length - 4} more` : ids.join(", ");
}

/** Movement sentence in the project's unit, e.g. "Move the seating 100 mm toward the screen". */
export function seatingMovementText(alt, unit) {
  const metres = Math.abs(finite(alt?.offsetMm) ?? 0) / 1000;
  const direction = alt?.direction === "toward screen" ? "toward the screen" : "away from the screen";
  return `Move the seating ${formatLength(metres, unit)} ${direction}`;
}

/** The RP22 parameter lines: before → after for P14, P18, P19 and P20. */
export function seatingParameterLines(alt) {
  const lines = [];
  const p14 = arrow(p14DbText(alt?.p14?.beforeDb), p14DbText(alt?.p14?.achievedDb));
  if (p14) lines.push(`P14 ${withLevels(p14, alt.p14.beforeLevel, alt.p14.achievedLevel)}`);
  const p18 = arrow(p18HzText(alt?.p18?.before?.hz), p18HzText(alt?.p18?.after?.hz));
  if (p18) lines.push(`P18 ${withLevels(p18, alt.p18.before.level, alt.p18.after.level)}`);
  const p19 = arrow(deviationText(alt?.before?.p19Db), deviationText(alt?.after?.p19Db));
  if (p19) lines.push(`P19 ${withLevels(p19, alt.before.p19Level, alt.after.p19Level)}`);
  const p20 = arrow(deviationText(alt?.before?.p20Db), deviationText(alt?.after?.p20Db));
  if (p20) lines.push(`P20 ${withLevels(p20, alt.before.p20Level, alt.after.p20Level)}`);
  return lines;
}

/** Which Primary / Secondary seats improve, and the RP22 levels that rise. */
export function seatingBenefitLines(alt) {
  const lines = [];
  const improved = (alt?.seats || []).filter(
    (s) => finite(s.beforeDb) != null && s.beforeDb - s.afterDb >= NAMED_SEAT_GAIN_DB,
  );
  const primary = improved.filter((s) => s.isPrimary);
  const secondary = improved.filter((s) => !s.isPrimary);
  if (primary.length) lines.push(`Primary seat${primary.length === 1 ? "" : "s"} ${seatNames(primary)} improve.`);
  if (secondary.length) lines.push(`Secondary seat${secondary.length === 1 ? "" : "s"} ${seatNames(secondary)} improve.`);
  const rises = (alt?.levelImprovements || []).map((r) => `${r.parameter} ${levelText(r.from)} → ${levelText(r.to)}`);
  if (rises.length) lines.push(`RP22 level improvement: ${rises.join(", ")}.`);
  else lines.push("No RP22 performance level changes, but the listening area is more consistent.");
  return lines;
}

/** The seats that would still be beyond the provisional seat limit, with their frequency. */
export function seatingRemainingText(alt) {
  const beyond = alt?.qualification?.seatsBeyondLimit || [];
  if (!beyond.length) return "Every seat would be within the provisional seat limit.";
  const hz = beyond.map((s) => finite(s.afterHz)).filter((v) => v != null && v >= 1);
  const where = hz.length ? ` at ${frequencyText(Math.min(...hz))}${hz.length > 1 && Math.max(...hz) - Math.min(...hz) >= 1 ? ` to ${frequencyText(Math.max(...hz))}` : ""}` : "";
  return `Seat${beyond.length === 1 ? "" : "s"} ${seatNames(beyond)} would still be beyond the provisional seat limit${where}.`;
}