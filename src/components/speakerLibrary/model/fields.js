// LIBRARY-02 — specification field definitions. Each field lists where every existing
// source states a value. The extractors only READ; they never alter or reconcile values.

import { cand, num, mmFromM } from "./candidates";

const reg = (ctx, fn, note) =>
  ctx.variants.map((v) => cand("registry", fn(v.entry), { role: v.entry.category, variant: v.key, note }));
const spd = (ctx, fn, note) =>
  ctx.speaker.map((r) => cand("speakerData", fn(r), { variant: r.id, note }));
const one = (source, value, note) => [cand(source, value, { note })];

const dbEvidence = (spec) => (spec?.approval_status === "Approved" ? "manufacturer" : "database_unapproved");
const db = (ctx, fn, note) => [
  cand("database", ctx.spec ? fn(ctx.spec) : null, {
    evidence: dbEvidence(ctx.spec),
    note: ctx.spec ? (typeof note === "function" ? note(ctx.spec) : note) : null,
  }),
];

const sensitivityBasis = (s) =>
  [s.sensitivity_basis || "basis not stated", s.sensitivity_measurement_basis || "space not stated",
    num(s.sensitivity_impedance_used_ohm) ? `at ${s.sensitivity_impedance_used_ohm} Ω` : null].filter(Boolean).join("; ");
const splBasis = (s) => [s.max_spl_basis || "basis not stated", s.max_spl_measurement_basis || "space not stated"].join("; ");
const stripPrefix = (text, prefix) => (typeof text === "string" ? text.replace(prefix, "").trim() : null);

const NOT_HELD = (id, label, unit, reason) => ({ id, label, unit, group: "not_held", reason, get: () => [] });

export const FIELDS = [
  // ── Physical ────────────────────────────────────────────────────────────
  { id: "width_mm", label: "Width", unit: "mm", group: "physical", get: (c) => [
    ...reg(c, (e) => e.widthMm), ...spd(c, (r) => mmFromM(r.widthM)),
    ...one("dimensions", mmFromM(c.dims?.dims?.widthM)), ...one("subwooferData", c.subDims?.w),
    ...db(c, (s) => s.width_mm)] },
  { id: "height_mm", label: "Height", unit: "mm", group: "physical", get: (c) => [
    ...reg(c, (e) => e.heightMm), ...spd(c, (r) => mmFromM(r.heightM)),
    ...one("dimensions", mmFromM(c.dims?.dims?.heightM)), ...one("subwooferData", c.subDims?.h),
    ...db(c, (s) => s.height_mm)] },
  { id: "depth_mm", label: "Depth", unit: "mm", group: "physical", get: (c) => [
    ...reg(c, (e) => e.depthMm), ...spd(c, (r) => mmFromM(r.depthM)),
    ...one("dimensions", mmFromM(c.dims?.dims?.depthM)), ...one("subwooferData", c.subDims?.d),
    ...db(c, (s) => s.depth_mm)] },
  { id: "diameter_mm", label: "Diameter (round products)", unit: "mm", group: "physical", get: (c) => [
    ...reg(c, (e) => e.diameterMm)] },
  { id: "weight_kg", label: "Weight", unit: "kg", group: "physical", get: (c) => [
    ...one("subwooferData", c.subPerf?.weight_kg), ...db(c, (s) => s.weight_kg)] },
  { id: "driver_configuration", label: "Driver configuration", unit: "", group: "physical", descriptive: true, get: (c) => [
    ...spd(c, (r) => stripPrefix(r.transducers, /^Transducers\s+/i)), ...one("subwooferData", c.subPerf?.drivers)] },
  { id: "enclosure", label: "Enclosure", unit: "", group: "physical", descriptive: true, get: (c) => [
    ...spd(c, (r) => stripPrefix(r.enclosure, /^Enclosure\s+/i)), ...db(c, (s) => s.cabinet_type)] },
  { id: "mounting", label: "Mounting", unit: "", group: "physical", descriptive: true, get: (c) => [
    ...spd(c, (r) => r.mounting), ...db(c, (s) => s.mounting_type)] },
  { id: "line_source", label: "Line source", unit: "", group: "physical", get: (c) => [
    ...spd(c, (r) => (typeof r.isLineSource === "boolean" ? r.isLineSource : null))] },

  // ── Electrical ──────────────────────────────────────────────────────────
  { id: "sensitivity_1w_1m", label: "Sensitivity, 1 W / 1 m", unit: "dB", group: "electrical", get: (c) => [
    ...reg(c, (e) => e.sensitivity_dB_1w1m), ...spd(c, (r) => num(r.sensitivity_db_1w_1m) ?? num(r.sensitivity)),
    ...one("subwooferData", c.subPerf?.sensitivity_db_1w_1m), ...one("overrides", c.override?.sensitivity_db),
    ...db(c, (s) => s.sensitivity_db, sensitivityBasis)] },
  { id: "sensitivity_2v83_1m", label: "Sensitivity, 2.83 V / 1 m", unit: "dB", group: "electrical", get: (c) => [
    ...reg(c, (e) => e.sensitivity_dB_2p83), ...spd(c, (r) => num(r.sensitivity_db_2v83_1m) ?? num(r.sensitivity_db_2p83v_1m))] },
  { id: "nominal_impedance_ohm", label: "Nominal impedance", unit: "Ω", group: "electrical", get: (c) => [
    ...reg(c, (e) => e.nominalOhms), ...spd(c, (r) => num(r.impedance_ohm) ?? num(r.impedance)),
    ...one("subwooferData", c.subPerf?.impedance_ohm), ...one("overrides", c.override?.impedance_ohms_nominal),
    ...db(c, (s) => s.nominal_impedance_ohm)] },
  { id: "minimum_impedance_ohm", label: "Minimum impedance", unit: "Ω", group: "electrical", get: (c) => [
    ...db(c, (s) => s.minimum_impedance_ohm)] },
  { id: "power_continuous_w", label: "Power handling (continuous / rated)", unit: "W", group: "electrical", get: (c) => [
    ...reg(c, (e) => e.max_power), ...spd(c, (r) => num(r.power_handling_w) ?? num(r.max_power)),
    ...one("subwooferData", c.subPerf?.power_handling_w), ...one("overrides", c.override?.power_handling_rms_w, "Described as RMS"),
    ...db(c, (s) => s.power_handling_continuous_w)] },
  { id: "power_peak_w", label: "Power handling (peak)", unit: "W", group: "electrical", get: (c) => [
    ...db(c, (s) => num(s.power_handling_peak_w) ?? num(s.peak_power_w))] },
  { id: "power_handling_vrms", label: "Power handling (voltage)", unit: "V rms", group: "electrical", get: (c) => [
    ...spd(c, (r) => r.power_handling_vrms)] },
  { id: "power_draw_nominal_w", label: "Nominal power draw", unit: "W", group: "electrical", get: (c) => [
    ...spd(c, (r) => r.power_draw_w_nominal)] },
  { id: "recommended_amplifier", label: "Recommended amplifier", unit: "", group: "electrical", descriptive: true, get: (c) => [
    ...one("subwooferData", c.subPerf?.amp),
    ...db(c, (s) => (num(s.recommended_amp_min_w) || num(s.recommended_amp_max_w)
      ? `${s.recommended_amp_min_w ?? "?"}–${s.recommended_amp_max_w ?? "?"} W` : null))] },

  // ── Acoustic ────────────────────────────────────────────────────────────
  { id: "frequency_low_hz", label: "Frequency range, low limit", unit: "Hz", group: "acoustic", get: (c) => [
    ...reg(c, (e) => e.frequency_response_low), ...spd(c, (r) => r.frequency_response_low),
    ...one("subwooferData", c.subPerf?.frequency_range_hz?.[0]), ...db(c, (s) => s.frequency_response_low_hz)] },
  { id: "frequency_high_hz", label: "Frequency range, high limit", unit: "Hz", group: "acoustic", get: (c) => [
    ...reg(c, (e) => e.frequency_response_high), ...spd(c, (r) => r.frequency_response_high),
    ...one("subwooferData", c.subPerf?.frequency_range_hz?.[1]), ...db(c, (s) => s.frequency_response_high_hz)] },
  { id: "usable_lf_minus6_hz", label: "Usable low-frequency limit (−6 dB)", unit: "Hz", group: "acoustic", get: (c) => [
    ...reg(c, (e) => e.usable_lf_hz_minus6db), ...reg(c, (e) => e.approvedUsableLfHzMinus6dB, "registry approvedUsableLfHzMinus6dB"),
    ...spd(c, (r) => r.usable_lf_response_hz_minus6), ...one("subwooferData", c.subPerf?.usable_lf_hz),
    ...one("bassCapability", c.variants[0]?.entry.bassCapability?.usableLF_neg6dB), ...db(c, (s) => s.usable_lf_minus6db_hz)] },
  { id: "coverage_horizontal_deg", label: "Nominal horizontal coverage", unit: "°", group: "acoustic", get: (c) => [
    ...reg(c, (e) => e.coverage_deg?.horizontal),
    ...spd(c, (r) => num(r.coverage_deg?.horizontal) ?? num(r.horizontal_dispersion_angle)),
    ...db(c, (s) => s.horizontal_dispersion_deg)] },
  { id: "coverage_vertical_deg", label: "Nominal vertical coverage", unit: "°", group: "acoustic", get: (c) => [
    ...reg(c, (e) => e.coverage_deg?.vertical),
    ...spd(c, (r) => num(r.coverage_deg?.vertical) ?? num(r.vertical_dispersion_angle)),
    ...db(c, (s) => s.vertical_dispersion_deg)] },
  { id: "coverage_window", label: "Coverage description", unit: "", group: "acoustic", descriptive: true, get: (c) => [
    ...spd(c, (r) => r.coverage_window)] },
  { id: "dispersion_knots", label: "Declared dispersion windows (−1.5 / −3 / −5 dB)", unit: "°", group: "acoustic", get: (c) => [
    ...reg(c, (e) => e.dispersion)] },
  { id: "hf_off_axis_16k", label: "Declared 16 kHz off-axis angles", unit: "°", group: "acoustic", get: (c) => [
    ...reg(c, (e) => e.hfOffAxis16k)] },
  { id: "built_in_tilt_deg", label: "Built-in axis tilt", unit: "°", group: "acoustic", get: (c) => [
    ...reg(c, (e) => e.builtInTiltDeg)] },
  { id: "tweeter_vertical_tilt_deg", label: "Tweeter vertical tilt", unit: "°", group: "acoustic", get: (c) => [
    ...spd(c, (r) => r.tweeter_vertical_tilt)] },

  // ── Output (SPL) ────────────────────────────────────────────────────────
  { id: "max_continuous_spl_halfspace", label: "Maximum continuous SPL, 1 m, half-space", unit: "dB", group: "spl", get: (c) => [
    ...reg(c, (e) => e.max_spl_cont_db_1m_halfspace), ...reg(c, (e) => e.approvedContinuousSplAt1mDb, "registry approvedContinuousSplAt1mDb (Dolby DART approved)"),
    ...spd(c, (r) => r.max_spl_cont_db_1m_halfspace), ...one("subwooferData", c.subPerf?.max_cont_spl_db_1m),
    ...one("overrides", c.override?.max_spl_cont_db_1m_halfspace),
    ...one("bassCapability", c.variants[0]?.entry.bassCapability?.maxSPL, "Maximum continuous SPL at 1 m, half-space"),
    ...db(c, (s) => s.max_continuous_spl_db, splBasis)] },
  { id: "max_peak_spl_halfspace", label: "Maximum peak SPL (CF 6 dB), 1 m, half-space", unit: "dB", group: "spl", get: (c) => [
    ...reg(c, (e) => e.max_spl_peak_db_cf6_1m_halfspace), ...reg(c, (e) => e.approvedPeakSplDb, "registry approvedPeakSplDb (Dolby DART approved)"),
    ...spd(c, (r) => r.max_spl_peak_db_cf6_1m_halfspace), ...one("subwooferData", c.subPerf?.max_peak_spl_db_1m_cf6),
    ...one("overrides", c.override?.max_spl_peak_db_1m_halfspace), ...db(c, (s) => s.max_peak_spl_db, splBasis)] },
  { id: "max_continuous_spl_anechoic", label: "Maximum continuous SPL, 1 m, anechoic", unit: "dB", group: "spl", get: (c) => [
    ...reg(c, (e) => e.max_spl_cont_db_1m_anechoic), ...spd(c, (r) => r.max_spl_cont_db_1m_anechoic)] },
  { id: "max_peak_spl_anechoic", label: "Maximum peak SPL (CF 6 dB), 1 m, anechoic", unit: "dB", group: "spl", get: (c) => [
    ...reg(c, (e) => e.max_spl_peak_db_cf6_1m_anechoic), ...spd(c, (r) => r.max_spl_peak_db_cf6_1m_anechoic)] },
  { id: "max_continuous_spl_30hz_halfspace", label: "Maximum continuous SPL at 30 Hz, half-space", unit: "dB", group: "spl", get: (c) => [
    ...reg(c, (e) => e.max_spl_cont_db_30hz_halfspace), ...reg(c, (e) => e.approvedContinuousSplAt30HzDb, "registry approvedContinuousSplAt30HzDb (Dolby DART approved)"),
    ...spd(c, (r) => num(r.max_spl_cont_db_30hz_halfspace) ?? num(r.max_spl_cont_db_30hz)),
    ...one("subwooferData", c.subPerf?.max_cont_spl_30hz_db_1m)] },
  { id: "max_continuous_spl_30hz_anechoic", label: "Maximum continuous SPL at 30 Hz, anechoic", unit: "dB", group: "spl", get: (c) => [
    ...reg(c, (e) => e.max_spl_cont_db_30hz_anechoic), ...spd(c, (r) => r.max_spl_cont_db_30hz_anechoic)] },
  { id: "max_spl_legacy", label: "Legacy maximum SPL field", unit: "dB", group: "spl", get: (c) => [
    ...reg(c, (e) => e.max_spl), ...spd(c, (r) => num(r.max_spl_cont_db_1m) ?? num(r.max_spl))] },
  { id: "crest_factor_db", label: "Crest factor used for peak SPL", unit: "dB", group: "spl", get: (c) => [
    ...one("overrides", c.override?.crest_factor_db)] },
  { id: "measurement_space", label: "SPL measurement space", unit: "", group: "spl", descriptive: true, get: (c) => [
    ...one("overrides", c.override?.measurement_space), ...db(c, (s) => s.measurement_space || s.max_spl_measurement_basis)] },

  // ── Protection and crossover ────────────────────────────────────────────
  { id: "recommended_high_pass_hz", label: "Recommended high-pass frequency", unit: "Hz", group: "protection", get: (c) => [
    ...reg(c, (e) => e.recommended_hpf_hz), ...spd(c, (r) => r.recommended_high_pass_hz)] },
  { id: "recommended_high_pass_slope", label: "Recommended high-pass slope", unit: "dB/octave", group: "protection", get: (c) => [
    ...reg(c, (e) => e.recommended_hpf_slope), ...spd(c, (r) => r.recommended_high_pass_slope_db_oct)] },
  { id: "bass_management_limits", label: "Bass-management crossover limits (default / min / max)", unit: "Hz", group: "protection", get: (c) => [
    ...one("crossover", c.crossoverLimits)] },
  { id: "internal_crossover", label: "Internal crossover points", unit: "", group: "protection", get: (c) => [
    ...spd(c, (r) => (num(r.crossover_lp_hz) || num(r.crossover_hp_hz) ? {
      low_pass_hz: r.crossover_lp_hz ?? null, low_pass_slope_db_oct: r.crossover_lp_slope_db_oct ?? null,
      high_pass_hz: r.crossover_hp_hz ?? null, high_pass_slope_db_oct: r.crossover_hp_slope_db_oct ?? null,
    } : null))] },

  // ── Held nowhere in Sound Proof ─────────────────────────────────────────
  NOT_HELD("acoustic_centre", "Acoustic centre", "mm", "No acoustic-centre offset is stored for any product."),
  NOT_HELD("driver_spacing", "Driver spacing", "mm", "Driver positions are not stored."),
  NOT_HELD("xmax_mm", "Xmax", "mm", "Driver excursion limits are not stored."),
  NOT_HELD("sd_cm2", "Sd (effective piston area)", "cm²", "Driver area is not stored."),
  NOT_HELD("thermal_limit", "Thermal capability", "", "No thermal or power-compression data is stored."),
  NOT_HELD("impedance_curve", "Impedance versus frequency", "Ω", "Only a nominal impedance is stored."),
];