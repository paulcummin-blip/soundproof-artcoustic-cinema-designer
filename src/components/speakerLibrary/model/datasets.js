// LIBRARY-02 — acoustic dataset descriptors. A dataset is listed only as available when
// Sound Proof actually holds the data. Everything else is listed as not held, with a
// reason. No data is generated, extrapolated or filled in.

import { getGenericDataset, isGenericDatasetUsable } from "@/components/data/polar/genericDatasetRegistry";
import { MODELS } from "@/components/models/speakers/registry";
import { deriveBeamwidth } from "./polarAnalysis";

const angleKeys = (plane) => Object.keys(plane).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
const csvNumber = (n) => (n === null || n === undefined ? "" : String(n));
const csv = (header, rows) => [header.join(","), ...rows.map((r) => r.map(csvNumber).join(","))].join("\n") + "\n";

function longPolarCsv(plane, planeName) {
  const rows = [];
  for (const angle of angleKeys(plane)) {
    for (const p of plane[angle]) rows.push([angle, p.frequency, p.spl]);
  }
  return csv([`${planeName}_angle_deg`, "frequency_hz", "spl_db"], rows);
}

// Wide matrix only when every angle shares one frequency grid; otherwise long format alone.
function matrixPolarCsv(plane, planeName) {
  const angles = angleKeys(plane);
  const grid = plane[angles[0]].map((p) => p.frequency);
  const sameGrid = angles.every((a) => plane[a].length === grid.length && plane[a].every((p, i) => p.frequency === grid[i]));
  if (!sameGrid) return null;
  const rows = grid.map((f, i) => [f, ...angles.map((a) => plane[a][i].spl)]);
  return csv(["frequency_hz", ...angles.map((a) => `${planeName}_${a}deg_spl_db`)], rows);
}

const unavailable = (id, group, label, reason) => ({
  id, group, label, availability: "unavailable", evidence: "unavailable", reason, details: [], files: () => [], chart: () => null,
});

function polarDatasets(entry, productKey) {
  const name = entry?.polarModel?.dataset;
  if (!name || !isGenericDatasetUsable(name)) return null;
  const data = getGenericDataset(name);
  const meta = data.metadata || {};
  const sharedWith = MODELS.filter((m) => m.polarModel?.dataset === name).map((m) => m.label).filter((l) => l !== entry.label);
  const hAngles = angleKeys(data.horizontal);
  const vAngles = angleKeys(data.vertical);
  const range = (plane) => {
    const f = Object.values(plane).flat().map((p) => p.frequency);
    return `${Math.min(...f)}–${Math.max(...f)} Hz`;
  };
  const conditions = [
    { k: "Dataset", v: name },
    { k: "Measurement type", v: meta.measurementType || "Not stated" },
    { k: "Units", v: meta.units ? `frequency ${meta.units.frequency}; level ${meta.units.spl}` : "frequency Hz; level dB (as stored)" },
    { k: "Reference", v: "Level relative to the measurement as stored. No normalisation, smoothing or resampling is applied by the library." },
    { k: "Axis tilt", v: `${entry.polarModel.axisTiltDeg}° (registry)` },
    ...(sharedWith.length ? [{ k: "Shared with", v: sharedWith.join(", ") }] : []),
  ];
  const source = "Stored in the application as converted per-angle JSON files. The original PAS/FRD measurement files are not held by Sound Proof.";
  let beam = null;
  const beamwidth = () => {
    if (!beam) beam = { horizontal: deriveBeamwidth(data.horizontal), vertical: deriveBeamwidth(data.vertical) };
    return beam;
  };

  return [
    {
      id: "on_axis_response", group: "frequency_response", label: "On-axis frequency response", availability: "available", evidence: "measured",
      datasetId: name, details: [...conditions, { k: "Frequency span", v: range({ 0: data.horizontal[0] }) },
        { k: "Points", v: String(data.horizontal[0].length) }, { k: "Source", v: source }],
      chart: () => ({ kind: "response", series: [{ name: "On axis (horizontal 0°)", points: data.horizontal[0] }] }),
      files: () => [{ folder: "csv", name: "on_axis_response.csv", content: csv(["frequency_hz", "spl_db"], data.horizontal[0].map((p) => [p.frequency, p.spl])) }],
    },
    {
      id: "horizontal_polar", group: "horizontal_dispersion", label: "Horizontal polar measurements", availability: "available", evidence: "measured",
      datasetId: name, details: [...conditions, { k: "Angles", v: `${hAngles.join(", ")}°` }, { k: "Frequency span", v: range(data.horizontal) }, { k: "Source", v: source }],
      chart: () => ({ kind: "polar", plane: "Horizontal", planeData: data.horizontal }),
      files: () => [
        { folder: "csv", name: "horizontal_polar_long.csv", content: longPolarCsv(data.horizontal, "horizontal") },
        ...(matrixPolarCsv(data.horizontal, "horizontal") ? [{ folder: "csv", name: "horizontal_polar_matrix.csv", content: matrixPolarCsv(data.horizontal, "horizontal") }] : []),
      ],
    },
    {
      id: "vertical_polar", group: "vertical_dispersion", label: "Vertical polar measurements", availability: "available", evidence: "measured",
      datasetId: name, details: [...conditions, { k: "Angles", v: `${vAngles.join(", ")}°` }, { k: "Frequency span", v: range(data.vertical) },
        { k: "Note", v: meta.onAxisShared ? "Vertical 0° shares the horizontal 0° on-axis response (designer confirmation recorded in the dataset notes)." : "As stored." }, { k: "Source", v: source }],
      chart: () => ({ kind: "polar", plane: "Vertical", planeData: data.vertical }),
      files: () => [
        { folder: "csv", name: "vertical_polar_long.csv", content: longPolarCsv(data.vertical, "vertical") },
        ...(matrixPolarCsv(data.vertical, "vertical") ? [{ folder: "csv", name: "vertical_polar_matrix.csv", content: matrixPolarCsv(data.vertical, "vertical") }] : []),
      ],
    },
    {
      id: "beamwidth", group: "directivity", label: "Beamwidth at −6 dB (horizontal and vertical)", availability: "available", evidence: "derived",
      datasetId: name,
      details: [
        { k: "Method", v: "For each 1/3-octave band from 100 Hz to 20 kHz, the mean level of the measured points in the band is compared with the on-axis level. The angle at which the level has fallen by 6 dB is interpolated linearly between measured angles. Beamwidth is the sum of the positive and negative half-angles." },
        { k: "Not reached", v: "Left blank where the level never falls by 6 dB within the measured angles. No value is extrapolated." },
        { k: "Status", v: "Derived from the measured slices above. It is not itself a measurement." },
      ],
      chart: () => ({ kind: "beamwidth", ...beamwidth() }),
      files: () => {
        const b = beamwidth();
        const toCsv = (rows) => csv(["frequency_hz", "positive_half_angle_deg", "negative_half_angle_deg", "beamwidth_deg"],
          (rows || []).map((r) => [r.frequency_hz, r.positive_half_angle_deg, r.negative_half_angle_deg, r.beamwidth_deg]));
        return [
          { folder: "derived", name: "beamwidth_horizontal_minus6db.csv", content: toCsv(b.horizontal) },
          { folder: "derived", name: "beamwidth_vertical_minus6db.csv", content: toCsv(b.vertical) },
        ];
      },
    },
    { ...unavailable("directivity", "directivity", "Directivity index and full-sphere directivity",
      "Only two orthogonal slices are held. A directivity index or three-dimensional balloon would require a combination model that has not been validated, so none is generated."), group: "directivity_sphere" },
  ];
}

function subwooferDatasets(entry, product, ctx) {
  const cap = entry?.bassCapability;
  if (!cap?.frequencyResponseCurve?.length) return null;
  const curve = cap.frequencyResponseCurve;
  const id = `${product.key}-engineering-curve`;
  const span = `${curve[0].frequency}–${curve[curve.length - 1].frequency} Hz`;
  const details = [
    { k: "Reference", v: cap.outputReference },
    { k: "Response model", v: cap.responseModel },
    { k: "Frequency span", v: span },
    { k: "Points", v: String(curve.length) },
    { k: "Source", v: "Sound Proof engineering curve in application code. The measurement behind it is not recorded." },
    ...(entry.graphDerivedDesignEstimate ? [{ k: "Registry flag", v: "Graph-derived design estimate: what the source graph represents (peak, continuous or design maximum) is not confirmed." }] : []),
  ];
  const csvRows = curve.map((p) => [p.frequency, p.spl, p.phaseDeg]);
  return [
    {
      id: "engineering_curve", group: "frequency_response", label: "Frequency-dependent output curve", availability: "available", evidence: "engineering_curve",
      datasetId: id, details,
      chart: () => ({ kind: "response", series: [{ name: "Engineering curve (SPL at 1 m)", points: curve.map((p) => ({ frequency: p.frequency, spl: p.spl })) }] }),
      files: () => [{ folder: "csv", name: "engineering_curve.csv", content: csv(["frequency_hz", "spl_db_1m_halfspace", "phase_deg"], csvRows) }],
    },
    {
      id: "max_spl_curve", group: "max_spl", label: "Frequency-dependent maximum SPL", availability: "available", evidence: "engineering_curve",
      datasetId: id, details: [...details, { k: "Note", v: "The maximum-SPL curve in the source is identical to the frequency-response curve." }],
      chart: () => ({ kind: "response", series: [{ name: "Maximum continuous SPL (1 m, half-space)", points: cap.maxSPLCurve }] }),
      files: () => [{ folder: "csv", name: "max_spl_curve.csv", content: csv(["frequency_hz", "spl_db"], cap.maxSPLCurve.map((p) => [p.frequency, p.spl])) }],
    },
    {
      id: "phase", group: "phase", label: "Phase response", availability: "available", evidence: "engineering_curve",
      datasetId: id, details: [...details, { k: "Note", v: "Phase values accompany the engineering curve. Their measurement source is not recorded." }],
      chart: () => ({ kind: "response", yLabel: "Phase (°)", series: [{ name: "Phase", points: curve.map((p) => ({ frequency: p.frequency, spl: p.phaseDeg })) }] }),
      files: () => [],
    },
    ...(ctx.speaker[0]?.realSplData ? [{
      id: "stored_response_table", group: "frequency_response", label: "Stored response table (speaker data table)", availability: "available", evidence: "application_stored",
      datasetId: `${product.key}-speaker-table`,
      details: [{ k: "Source", v: "realSplData in the speaker data table. Despite the name, its measurement source is not recorded." }, { k: "Points", v: String(Object.keys(ctx.speaker[0].realSplData).length) }],
      chart: () => ({ kind: "response", series: [{ name: "Stored response table", points: Object.entries(ctx.speaker[0].realSplData).map(([f, s]) => ({ frequency: Number(f), spl: s })).sort((a, b) => a.frequency - b.frequency) }] }),
      files: () => [{ folder: "csv", name: "stored_response_table.csv", content: csv(["frequency_hz", "spl_db"], Object.entries(ctx.speaker[0].realSplData).map(([f, s]) => [Number(f), s]).sort((a, b) => a[0] - b[0])) }],
    }] : []),
  ];
}

export function buildDatasets(product, ctx) {
  const entry = ctx.variants.find((v) => v.entry.polarModel)?.entry || ctx.variants[0]?.entry;
  const present = polarDatasets(entry, product.key) || subwooferDatasets(entry, product, ctx) || [];
  const have = new Set(present.map((d) => d.group));
  const out = [...present];

  const gap = (id, group, label, reason) => { if (!have.has(group)) out.push(unavailable(id, group, label, reason)); };
  gap("on_axis_response", "frequency_response", "On-axis frequency response", "No measured or engineering response curve is stored for this product. Only a frequency range and a −6 dB low-frequency limit are held.");
  gap("horizontal_polar", "horizontal_dispersion", "Horizontal polar measurements", "No horizontal polar measurements are stored. Only nominal coverage angles are held.");
  gap("vertical_polar", "vertical_dispersion", "Vertical polar measurements", "No vertical polar measurements are stored. Only nominal coverage angles are held.");
  gap("beamwidth", "directivity", "Beamwidth", "Beamwidth requires measured polar data, which is not held for this product.");
  gap("directivity", "directivity_sphere", "Directivity index and full-sphere directivity", "No full-sphere or slice data is stored.");
  gap("phase", "phase", "Phase response", "No phase data is stored for this product.");
  out.push(unavailable("impulse_response", "impulse", "Impulse response", "No impulse-response data is stored for any product."));
  gap("max_spl_curve", "max_spl", "Frequency-dependent maximum SPL", "Only broadband maximum SPL values are stored (see Product Specifications). No frequency-dependent maximum-output data is held.");
  out.push(unavailable("excursion_thermal", "excursion_thermal", "Driver excursion and thermal capability", "No Xmax, Sd, excursion-limited or thermal-limited output data is stored."));
  return out;
}