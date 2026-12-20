// components/utils/renderSafe.js

// The report's not-stated marker. A stored "—" states that there is NO result,
// so it is never a stated value. Where a published result carries both a
// placeholder text and the real number (P18 and P14 publish valueText "—" when
// the bass presentation had no formatted text, while the published value itself
// is the achieved extension), reading the dash as stated hid the number and left
// the parameter's result box showing a dash on every report.
const UNSTATED_MARKERS = new Set(["—", "–", "-", "--"]);

// A report value is stated only when it is genuinely present. Numeric zero and
// the string "0" are valid; null, undefined, blank strings, a dash placeholder
// and NaN are not.
export function isStatedPrimitive(v) {
  if (v == null) return false;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (UNSTATED_MARKERS.has(trimmed)) return false;
    return trimmed !== "" && trimmed.toLowerCase() !== "nan";
  }
  return typeof v === "boolean";
}

export function firstStatedPrimitive(values, fallback = "—") {
  const list = Array.isArray(values) ? values : [values];
  const stated = list.find(isStatedPrimitive);
  return stated === undefined ? fallback : renderPrimitive(stated);
}

export function renderPrimitive(v) {
  if (v == null) return "—";
  const t = typeof v;
  if (t === "number") return Number.isFinite(v) ? String(v) : "—";
  if (t === "string") {
    const trimmed = v.trim();
    return trimmed && trimmed.toLowerCase() !== "nan" ? v : "—";
  }
  if (t === "boolean") return String(v);

  // Special-case our RP22 angle-level objects
  if (t === "object" && ("angleDeg" in v || "levelKey" in v || "range" in v)) {
    const lvl = v.levelKey ?? "";
    const ang = Number.isFinite(v.angleDeg) ? `${v.angleDeg.toFixed(1)}°` : "";
    const rng = Array.isArray(v.range) && v.range.length === 2
      ? ` (${v.range[0]}–${v.range[1]}°)`
      : "";
    return `${lvl}${lvl && (ang || rng) ? " — " : ""}${ang}${rng}`.trim() || "[angle]";
  }

  // Fallback – never return a raw object to JSX
  try { return JSON.stringify(v); } catch { return String(v); }
}