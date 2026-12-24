// imperialMeasurement.js
//
// ADI-INT-01A. The ONE imperial dimension authority.
//
// Metres remain the sole canonical engineering unit. Everything here converts
// at the input and display boundaries only: nothing in this module is ever
// stored as geometry, and no consumer may hold a second imperial copy of a
// design. Exact international constants only:
//
//   1 inch = 25.4 mm exactly
//   1 foot = 304.8 mm exactly
//   12 inches = 1 foot
//
// Pure module (no imports, no DOM) so it can be exercised directly by the
// regression suites and used by every consumer of measurementUnits.js.

export const MM_PER_INCH = 25.4;
export const MM_PER_FOOT = 304.8;
export const INCHES_PER_FOOT = 12;
export const IMPERIAL_UNIT = "ft";

// Display resolution for feet-and-inches presentation: the nearest 1/8 inch
// (3.175 mm). This is an architectural design drawing, not a manufacturing
// tolerance: eighth-inch readings are legible and never imply precision the
// design does not have. Input still accepts any finer fraction a designer
// supplies (sixteenths and beyond); the completed entry is converted once and
// committed at whole-millimetre resolution by the engineering input boundary.
export const DISPLAY_DENOMINATOR = 8;

// Typographic fractions a designer may paste from a plan or a specification.
const VULGAR_FRACTIONS = {
  "½": "1/2", "¼": "1/4", "¾": "3/4",
  "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8",
};

const FEET_WORDS = "foot|feet|ft\\.?";
const INCH_WORDS = "inches|inch|in\\.?";
// A number token: "12", "12.6", "1/2", "3 1/2". Longest forms first so that
// "3 1/2" is never read as "3".
const NUM = String.raw`\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?`;
const FEET_TOKEN = `(${NUM})\\s*(?:'|${FEET_WORDS})`;
const INCH_TOKEN = `(${NUM})\\s*(?:"|${INCH_WORDS})`;
// An explicitly labelled metric measurement, accepted for imperial entry so a
// designer can mix architectural plans with metric product and construction data.
const METRIC_TOKEN = /(?:^|[^a-z0-9])(\d+(?:[.,]\d+)?)\s*(mm|cm|m)(?![a-z0-9])/i;

const METRIC_ENTRY = /^(\d+(?:[.,]\d+)*)\s*(mm|cm|m)$/i;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/**
 * The engineering input boundary: nearest whole millimetre, exact halves away
 * from zero. Applied ONCE, to the fully converted value, never to the feet,
 * inches or fractional parts separately. The epsilon absorbs binary float
 * residue from the exact inch conversion (147.5 in reads 3746.5000000000005 mm),
 * so a true half still rounds away from zero.
 */
export function roundMetresToWholeMillimetre(metres) {
  const n = Number(metres);
  if (!Number.isFinite(n)) return null;
  const mm = n * 1000;
  const rounded = Math.floor(Math.abs(mm) + 0.5 + 1e-9);
  return (mm < 0 ? -rounded : rounded) / 1000;
}

/** Typographic primes, curly quotes and vulgar fractions -> plain ASCII marks. */
function normaliseInput(raw) {
  let s = String(raw == null ? "" : raw);
  s = s.replace(/[\u2019\u2018\u2032\u0060\u00b4]/g, "'");
  s = s.replace(/[\u201d\u201c\u2033]/g, '"');
  for (const [glyph, plain] of Object.entries(VULGAR_FRACTIONS)) {
    s = s.split(glyph).join(` ${plain}`);
  }
  return s.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

/** "12" | "12.6" | "1/2" | "3 1/2" -> number, or null when malformed. */
function numberValue(token) {
  const text = String(token == null ? "" : token).trim().replace(",", ".");
  let m;
  if ((m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(text))) {
    const denominator = Number(m[3]);
    if (!denominator) return null;
    return Number(m[1]) + Number(m[2]) / denominator;
  }
  if ((m = /^(\d+)\s*\/\s*(\d+)$/.exec(text))) {
    const denominator = Number(m[2]);
    if (!denominator) return null;
    return Number(m[1]) / denominator;
  }
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  return null;
}

/**
 * Parse one typed imperial dimension into canonical metres.
 *
 * Accepted, unambiguous forms:
 *   20' 6"   20'6"   20 ft 6 in   20ft 6in   20 feet 6 inches
 *   20.5 ft   246 in   246"   12' 3 1/2"   12' 3½"   6' 0"   6'
 *   8 1/2"   1/16"   12' 6   (the foot mark fixes the first value as feet, so
 *                            the remainder can only be inches)
 *   600 mm   60 cm   0.6 m   (explicitly labelled metric, for mixed sources)
 *
 * Rejected, never guessed at:
 *   12' -4"   12' 6/0"   12 feet seven   mixed or contradictory units
 *   non-finite values, and anything else that is not one of the forms above.
 *
 * A bare number is the unit the field itself displays and labels (`defaultUnit`),
 * so "12.6" is 12.6 feet, never 12 feet 6 inches.
 *
 * @returns {{ok: true, metres: number, unit: string} | {ok: false, reason: string}}
 */
export function parseImperialDimension(raw, { allowNegative = false, defaultUnit = IMPERIAL_UNIT } = {}) {
  const original = String(raw == null ? "" : raw).trim();
  if (!original) return { ok: false, reason: "empty" };

  let text = normaliseInput(original);
  let sign = 1;
  if (/^[+-]/.test(text)) {
    if (!allowNegative) return { ok: false, reason: "negative" };
    if (text[0] === "-") sign = -1;
    text = text.slice(1).trim();
  }
  if (!text) return { ok: false, reason: "empty" };

  const metric = METRIC_TOKEN.exec(text);
  if (metric) {
    // An explicitly labelled metric measurement may never be combined with
    // feet or inches in the same entry.
    if (/['"]/.test(text) || new RegExp(`\\b(?:${FEET_WORDS}|${INCH_WORDS})\\b`, "i").test(text)) {
      return { ok: false, reason: "mixed" };
    }
    // The whole entry must be that one measurement: "5 m 20 cm" is never read as 5 m.
    const whole = METRIC_ENTRY.exec(text);
    if (!whole) return { ok: false, reason: "invalid" };
    const unit = whole[2].toLowerCase();
    // "4,500 mm" is how the application itself writes millimetres; otherwise a
    // comma is a decimal comma.
    const digits = unit === "mm" && /^\d{1,3}(,\d{3})+$/.test(whole[1])
      ? whole[1].replace(/,/g, "")
      : whole[1].replace(",", ".");
    const value = Number(digits);
    if (!Number.isFinite(value)) return { ok: false, reason: "invalid" };
    return { ok: true, metres: (sign * value) / { mm: 1000, cm: 100, m: 1 }[unit], unit };
  }

  const feetOnly = new RegExp(`^${FEET_TOKEN}$`, "i").exec(text);
  if (feetOnly) {
    const feet = numberValue(feetOnly[1]);
    if (feet === null) return { ok: false, reason: "invalid" };
    return { ok: true, metres: sign * feet * 0.3048, unit: IMPERIAL_UNIT };
  }

  const feetAndInches = new RegExp(`^${FEET_TOKEN}\\s*${INCH_TOKEN}$`, "i").exec(text);
  if (feetAndInches) {
    const feet = numberValue(feetAndInches[1]);
    const inches = numberValue(feetAndInches[2]);
    if (feet === null || inches === null) return { ok: false, reason: "invalid" };
    return { ok: true, metres: sign * (feet * 0.3048 + inches * 0.0254), unit: IMPERIAL_UNIT };
  }

  // "12' 6": the foot mark has fixed the first value as feet, so a trailing
  // bare number can only be inches.
  const feetThenBareInches = new RegExp(`^${FEET_TOKEN}\\s+(${NUM})$`, "i").exec(text);
  if (feetThenBareInches) {
    const feet = numberValue(feetThenBareInches[1]);
    const inches = numberValue(feetThenBareInches[2]);
    if (feet === null || inches === null) return { ok: false, reason: "invalid" };
    return { ok: true, metres: sign * (feet * 0.3048 + inches * 0.0254), unit: IMPERIAL_UNIT };
  }

  const inchesOnly = new RegExp(`^${INCH_TOKEN}$`, "i").exec(text);
  if (inchesOnly) {
    const inches = numberValue(inchesOnly[1]);
    if (inches === null) return { ok: false, reason: "invalid" };
    return { ok: true, metres: sign * inches * 0.0254, unit: IMPERIAL_UNIT };
  }

  const bare = numberValue(text);
  if (bare !== null) {
    return defaultUnit === IMPERIAL_UNIT
      ? { ok: true, metres: sign * bare * 0.3048, unit: IMPERIAL_UNIT }
      : { ok: true, metres: sign * bare * 0.0254, unit: "in" };
  }

  return { ok: false, reason: "invalid" };
}

/** Round metres to whole display units of `denominator` per inch. */
function toSixteenths(metres, denominator) {
  return Math.round((Math.abs(Number(metres)) * 1000 * denominator) / MM_PER_INCH);
}

/**
 * Canonical metres -> architectural feet and inches at the display resolution.
 * Fractional carry is handled in integer display units, so 11.99" reads
 * "1' 0"" and never "0' 12"".
 *   6.2484 -> 20' 6"      3.7465 -> 12' 3 1/2"     2.4384 -> 8' 0"
 *   0.0127 -> 1/2"        0      -> 0"
 */
export function formatImperialFeetInches(metres, { denominator = DISPLAY_DENOMINATOR } = {}) {
  const m = Number(metres);
  if (!Number.isFinite(m)) return "";
  const unitsPerFoot = INCHES_PER_FOOT * denominator;
  const total = toSixteenths(m, denominator);
  const feet = Math.floor(total / unitsPerFoot);
  const remainder = total - feet * unitsPerFoot;
  const wholeInches = Math.floor(remainder / denominator);
  const fractionUnits = remainder % denominator;
  let fraction = "";
  if (fractionUnits) {
    const divisor = gcd(fractionUnits, denominator);
    fraction = ` ${fractionUnits / divisor}/${denominator / divisor}`;
  }
  const inches = wholeInches === 0 && fraction ? fraction.trim() : `${wholeInches}${fraction}`;
  const text = feet > 0 ? `${feet}' ${inches}"` : `${inches}"`;
  return m < 0 && total > 0 ? `-${text}` : text;
}

/** Canonical metres -> inches only, at the display resolution ("246"", "1/2""). */
export function formatImperialInches(metres, { denominator = DISPLAY_DENOMINATOR } = {}) {
  const m = Number(metres);
  if (!Number.isFinite(m)) return "";
  const total = toSixteenths(m, denominator);
  const wholeInches = Math.floor(total / denominator);
  const fractionUnits = total % denominator;
  let fraction = "";
  if (fractionUnits) {
    const divisor = gcd(fractionUnits, denominator);
    fraction = ` ${fractionUnits / divisor}/${denominator / divisor}`;
  }
  const inches = wholeInches === 0 && fraction ? fraction.trim() : `${wholeInches}${fraction}`;
  return `${m < 0 && total > 0 ? "-" : ""}${inches}"`;
}

/** Default architectural presentation used everywhere a length is shown. */
export function formatImperial(metres) {
  return formatImperialFeetInches(metres);
}

/**
 * Dual presentation for issued documents: metric is primary, imperial secondary.
 *   4.5 m -> "4,500 mm (14' 9 1/8")"
 * Both parts come from the same authoritative metric geometry; the imperial
 * part is never used to derive the metric value.
 * Presentation only; used where the document measurement preference is "both".
 */
export function formatDualMeasurement(metres, metricUnit = "mm") {
  const m = Number(metres);
  if (!Number.isFinite(m)) return "";
  const factor = metricUnit === "m" ? 1 : metricUnit === "cm" ? 100 : 1000;
  const metricValue = Math.round(m * factor);
  const metricText = `${metricValue.toLocaleString("en-GB")} ${metricUnit}`;
  const imperialText = formatImperialFeetInches(m);
  return imperialText ? `${metricText} (${imperialText})` : metricText;
}