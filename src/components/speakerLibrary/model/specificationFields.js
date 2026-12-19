// LIBRARY-03A — the browser's mirror of the editable-field table in
// base44/shared/speakerLibrary/specificationRules.js (the server is the authority).
// test/speaker-library-field-mirror.test.mjs asserts the two tables agree.

export const SENSITIVITY_BASES = ["1W/1m", "2.83V/1m", "unknown"];
export const SPL_BASES = ["AES", "IEC", "continuous", "peak", "manufacturer unspecified", "calculated", "unknown"];
export const SPACES = ["free-space", "half-space", "in-room", "unspecified"];
export const NOT_STATED = ["unknown", "unspecified"];

const num = (label, unit, min, max, sensitive = true) => ({ label, type: "number", unit, min, max, sensitive });
const text = (label, sensitive = false) => ({ label, type: "string", unit: "", sensitive });
const choice = (label, values, sensitive = true) => ({ label, type: "enum", unit: "", values: values.filter((v) => !NOT_STATED.includes(v)), sensitive });

export const SPEC_FIELDS = {
  width_mm: num("Width", "mm", 10, 5000, false),
  height_mm: num("Height", "mm", 10, 5000, false),
  depth_mm: num("Depth", "mm", 10, 5000, false),
  weight_kg: num("Weight", "kg", 0.1, 500, false),
  cabinet_type: text("Enclosure"),
  mounting_type: text("Mounting"),
  sensitivity_db: num("Sensitivity", "dB", 70, 110),
  sensitivity_basis: choice("Sensitivity reference", SENSITIVITY_BASES),
  sensitivity_band_conditions: text("Sensitivity conditions", true),
  nominal_impedance_ohm: num("Nominal impedance", "Ω", 1, 32),
  minimum_impedance_ohm: num("Minimum impedance", "Ω", 0.5, 32),
  power_handling_continuous_w: num("Power handling (continuous / rated)", "W", 1, 10000),
  power_handling_peak_w: num("Power handling (peak)", "W", 1, 20000),
  frequency_response_low_hz: num("Frequency range, low limit", "Hz", 5, 1000),
  frequency_response_high_hz: num("Frequency range, high limit", "Hz", 500, 100000),
  usable_lf_minus6db_hz: num("Usable low-frequency limit (−6 dB)", "Hz", 5, 1000),
  horizontal_dispersion_deg: num("Nominal horizontal coverage", "°", 1, 360),
  vertical_dispersion_deg: num("Nominal vertical coverage", "°", 1, 360),
  max_continuous_spl_db: num("Maximum continuous SPL", "dB", 70, 160),
  max_peak_spl_db: num("Maximum peak SPL", "dB", 70, 170),
  max_spl_basis: choice("Maximum SPL basis", SPL_BASES),
  max_spl_test_conditions: text("Maximum SPL conditions", true),
  measurement_space: choice("SPL measurement space", SPACES),
};

const STATES = ["value", "unknown", "not_applicable"];
const isBlank = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && !Number.isFinite(v));

export function specValues(spec) {
  const out = {};
  for (const prop of Object.keys(SPEC_FIELDS)) {
    const v = spec?.[prop];
    if (!isBlank(v) && !(SPEC_FIELDS[prop].type === "enum" && NOT_STATED.includes(String(v)))) out[prop] = v;
  }
  return out;
}

export function normaliseMeta(m) {
  const meta = {};
  for (const [prop, raw] of Object.entries(m || {})) {
    if (!SPEC_FIELDS[prop] || !raw || typeof raw !== "object") continue;
    meta[prop] = {
      state: STATES.includes(raw.state) ? raw.state : "value",
      source_reference: typeof raw.source_reference === "string" ? raw.source_reference : "",
    };
  }
  return meta;
}