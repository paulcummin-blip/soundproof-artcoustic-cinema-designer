// LIBRARY-02 — "Sound Proof Engineering Values".
// Shows the values the existing calculation code resolves for a product, by calling the
// SAME resolver functions the calculations use (not re-implementations) wherever one is
// exported. The only mirrored rule is the Central SPL engine's speaker-table lookup, which
// is not exported; it is copied here for display and labelled as such.

import { resolveSpeakerSplMeta } from "@/components/utils/spl/speakerSplMeta";
import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { validatePolarModel } from "@/components/utils/rp22/polarModelValidation";
import { num, mmFromM } from "./candidates";
import { SOURCES } from "./vocabulary";

const val = (id, label, value, unit = "", note = null) => ({ id, label, value: value ?? null, unit, note });
const finite = (v) => (Number.isFinite(v) ? v : null);

function registryEntryValues(variantKey) {
  const spl = resolveSpeakerSplMeta(variantKey);
  if (spl.notFound) return null;
  const meta = getSpeakerModelMeta(variantKey);
  const rawSensitivity = meta.sensitivity_dB_1w1m;
  return [
    val("sensitivity", "Sensitivity (1 W / 1 m)", finite(spl.sensitivity_db_1w_1m), "dB",
      rawSensitivity == null ? "Registry states no sensitivity: the adapter's generic 87 dB fallback applies." : null),
    val("power_limit", "Power handling used as limit", finite(spl.power_handling_w), "W",
      Number.isFinite(spl.power_handling_w) ? null : "No power rating in the registry: no power limit is applied."),
    val("cont_halfspace", "Continuous SPL cap, half-space", finite(spl.max_spl_cont_db_1m_halfspace), "dB",
      variantKey.endsWith("_s") ? "Surround variant: caps are inherited from the base model when absent." : null),
    val("peak_halfspace", "Peak SPL, half-space", finite(spl.max_spl_peak_db_cf6_1m_halfspace), "dB"),
    val("cont_anechoic", "Continuous SPL, anechoic", finite(spl.max_spl_cont_db_1m_anechoic), "dB"),
    val("peak_anechoic", "Peak SPL, anechoic", finite(spl.max_spl_peak_db_cf6_1m_anechoic), "dB"),
    val("usable_lf", "Usable low-frequency limit (−6 dB)", finite(meta.usable_lf_hz_minus6db), "Hz"),
    val("width_mm", "Width", mmFromM(meta.widthM), "mm"),
    val("height_mm", "Height", mmFromM(meta.heightM), "mm"),
    val("depth_mm", "Depth", mmFromM(meta.depthM), "mm"),
  ];
}

// Mirrors findSpeakerData() and the effectiveMeta block of calculateSplAtPoint() in
// centralSplEngine.jsx. Display copy only: the engine itself is not touched or called.
const engineLookupKey = (name) => String(name).toLowerCase().replace(/[-_\s]/g, "");
export function lookupInSpeakerTable(name, records) {
  if (!name) return null;
  const wanted = engineLookupKey(name);
  return records.find((r) => engineLookupKey(r.model || "") === wanted || r.id === name) || null;
}

function isQuasiLine(record) {
  const id = String(record.id ?? "").toLowerCase();
  const model = String(record.model ?? "").toLowerCase();
  const eligibleFamily = id.startsWith("spitfire-q-") || model.includes("spitfire q")
    || id === "evolve-6-3" || model.includes("evolve 6-3") || id === "evolve-8-4" || model.includes("evolve 8-4");
  return Boolean(record.isLineSource) && eligibleFamily;
}

function speakerTableValues(record) {
  const power = num(record.power_handling_w) || num(record.max_power) || null;
  return [
    val("sensitivity", "Sensitivity (1 W / 1 m)", num(record.sensitivity_db_1w_1m) || num(record.sensitivity) || 87, "dB",
      num(record.sensitivity_db_1w_1m) || num(record.sensitivity) ? null : "No sensitivity stated: the engine's generic 87 dB fallback applies."),
    val("power_limit", "Power handling used as limit", power, "W", power ? null : "No power rating: no power limit is applied."),
    val("cont_halfspace", "Continuous SPL cap", num(record.max_spl_cont_db_1m_halfspace) || num(record.max_spl_cont_db_1m) || num(record.max_spl) || null, "dB",
      "Order of precedence: half-space, then continuous 1 m, then legacy max SPL."),
    val("peak_halfspace", "Peak SPL cap", num(record.max_spl_peak_db_cf6_1m_halfspace) || num(record.max_spl_peak_db_cf6_1m) || num(record.peak_spl) || null, "dB"),
    val("recommended_amp_max", "Recommended amplifier ceiling", num(record.recommended_amp_max_w) || null, "W"),
    val("quasi_line", "Quasi-line distance benefit", isQuasiLine(record) ? "Eligible (0 to 2 dB between 2× and 8× cabinet height)" : "Not eligible", ""),
  ];
}

function polarMode(entry) {
  const model = entry.polarModel;
  if (model?.type === "measured" && validatePolarModel(model).readyForMeasuredP17) {
    return { mode: "Measured polar dataset", detail: `Dataset ${model.dataset}; axis tilt ${model.axisTiltDeg}°.` };
  }
  if (entry.dispersion) return { mode: "Declared dispersion windows (estimated)", detail: "Estimated from the model's declared dispersion windows." };
  return { mode: "Role-family estimate", detail: "No product coverage data: an estimated window for the role family is used." };
}

export function buildEngineeringValues(product, ctx, sources) {
  const pathways = [];

  pathways.push({
    id: "registry_spl_meta",
    label: "Registry metadata pathway",
    source: SOURCES.registry,
    status: "effective",
    summary: "Values produced by resolveSpeakerSplMeta() and getSpeakerModelMeta(): the metadata the Room Designer passes to the SPL engine and RP22 calculations.",
    entries: ctx.variants.map((v) => ({
      scope: `${v.entry.label} · ${v.entry.category}${v.key.endsWith("_s") ? " (surround selector variant)" : ""}`,
      values: registryEntryValues(v.key) || [],
    })),
  });

  const lookups = [product.name, ...ctx.variants.map((v) => v.key)].filter((n, i, all) => all.indexOf(n) === i)
    .map((name) => ({ input: name, matched: Boolean(lookupInSpeakerTable(name, sources.speakerRecords)) }));
  pathways.push({
    id: "central_spl_table",
    label: "Central SPL engine speaker-table pathway",
    source: SOURCES.speakerData,
    status: ctx.speaker.length ? "effective" : "no_record",
    summary: "Used by the Central SPL engine only when the caller supplies no metadata; the engine then looks the model up in the speaker data table.",
    entries: ctx.speaker.map((r) => ({ scope: r.model, values: speakerTableValues(r) })),
    lookups,
    lookupNote: "Lookup rule (mirrored): lowercased model name with hyphens, underscores and spaces removed, or exact id.",
  });

  const base = ctx.variants[0]?.entry;
  if (product.isSubwoofer && base?.bassCapability) {
    const cap = base.bassCapability;
    const freqs = (cap.frequencyResponseCurve || []).map((p) => p.frequency);
    pathways.push({
      id: "bass_engine",
      label: "Bass engine product capability",
      source: SOURCES.bassCapability,
      status: "effective",
      summary: "Frequency-dependent engineering curve used for product-limited output. Outside the curve's frequency span no product authority exists.",
      entries: [{
        scope: base.label,
        values: [
          val("usable_lf", "Usable low-frequency limit (−6 dB)", cap.usableLF_neg6dB, "Hz"),
          val("max_spl", "Maximum SPL", cap.maxSPL, "dB", cap.outputReference),
          val("response_model", "Response model", cap.responseModel, ""),
          val("curve_span", "Curve frequency span", freqs.length ? `${Math.min(...freqs)}–${Math.max(...freqs)} Hz (${freqs.length} points)` : null, ""),
          val("graph_derived", "Graph-derived design estimate", base.graphDerivedDesignEstimate ? "Yes" : "No", "",
            "The registry flags this curve as a design estimate pending confirmation of what the source graph represents."),
          val("dart", "Dolby DART approved continuous SPL", base.dolbyDartApproved ? `${base.approvedContinuousSplAt1mDb} dB at 1 m; ${base.approvedContinuousSplAt30HzDb} dB at 30 Hz` : null, ""),
        ],
      }],
    });
  }

  pathways.push({
    id: "p17_coverage",
    label: "RP22 P17 coverage-window basis",
    source: SOURCES.registry,
    status: "effective",
    summary: "How the P17 coverage windows are sourced for this product (measured dataset, then declared dispersion, then role-family estimate).",
    entries: ctx.variants.map((v) => {
      const mode = polarMode(v.entry);
      return { scope: `${v.entry.label} · ${v.entry.category}`, values: [val("mode", "Basis", mode.mode, "", mode.detail)] };
    }),
  });

  if (!product.isSubwoofer && ctx.crossoverLimits) {
    const l = ctx.crossoverLimits;
    pathways.push({
      id: "crossover_limits",
      label: "Bass-management crossover limits",
      source: SOURCES.crossover,
      status: "effective",
      summary: "Mandatory crossover range for this model. A modelling convention for the design prediction.",
      entries: [{ scope: product.name, values: [
        val("default", "Default crossover", l.defaultHz, "Hz"), val("min", "Minimum", l.minHz, "Hz"), val("max", "Maximum", l.maxHz, "Hz")] }],
    });
  }

  if (ctx.override) {
    pathways.push({
      id: "evolve_overrides",
      label: "Evolve SPL override map",
      source: SOURCES.overrides,
      status: "not_consumed",
      summary: "Defined in application code but imported by no calculation module. Shown for transparency; it is not an effective value.",
      entries: [{ scope: product.name, values: Object.entries(ctx.override).map(([k, v]) => val(k, k, v, "")) }],
    });
  }

  pathways.push({
    id: "database_specification",
    label: "Speaker Database specification",
    source: SOURCES.database,
    status: ctx.spec ? "not_consumed" : "no_record",
    summary: ctx.spec
      ? "Read by administrator review and the RP22 Speaker Capability comparison. No room-design calculation reads it."
      : "No Speaker Database record matches this product in the data read.",
    entries: [],
  });

  const registryBase = pathways[0].entries[0]?.values || [];
  const tableBase = pathways[1].entries[0]?.values || [];
  const pick = (list, id) => list.find((v) => v.id === id)?.value ?? null;
  const comparison = [
    ["sensitivity", "Sensitivity (1 W / 1 m)", "dB"],
    ["power_limit", "Power handling used as limit", "W"],
    ["cont_halfspace", "Continuous SPL cap", "dB"],
    ["peak_halfspace", "Peak SPL cap", "dB"],
  ].map(([id, label, unit]) => {
    const a = pick(registryBase, id);
    const b = tableBase.length ? pick(tableBase, id) : undefined;
    return {
      id, label, unit,
      values: { registry_spl_meta: a, central_spl_table: b === undefined ? null : b },
      differs: b !== undefined && a !== null && b !== null && Math.abs(a - b) > 1e-9,
    };
  });

  const authority = [
    "Central SPL engine: when the caller supplies metadata, that metadata is used. Only when none is supplied does the engine look the model up in the speaker data table. Which pathway applies is therefore decided at each call site.",
    "RP22 and Room Designer geometry read the registry. The registry is the only pathway that carries role-specific (LCR or surround) entries.",
    ...(ctx.override ? ["The Evolve SPL override map is not imported by any application module and does not affect any calculation."] : []),
    "Speaker Database specifications do not feed any room-design calculation.",
  ];

  return { pathways, comparison, authority };
}