// LIBRARY-02 — portable, versioned export of one product.
// Competing values are preserved under their sources; the export never picks a winner.

import JSZip from "jszip";
import { EVIDENCE_CLASSES, EXPORT_FORMAT, SOURCES } from "../model/vocabulary";
import { METHODOLOGY, methodologyMarkdown } from "./methodology";
import { loadOriginalDatasetFiles } from "./rawDatasets";

const csvCell = (v) => {
  if (v === null || v === undefined) return "";
  const text = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const sourceView = (id) => ({ source_id: id, source_label: SOURCES[id]?.label || id, source_module: SOURCES[id]?.module || null });

export function datasetPackagePath(datasetRoot, dataset) {
  return `${datasetRoot}/${dataset.datasetId}`;
}

/** The product's JSON export. `datasetRoot` is where datasets sit relative to the package. */
export function productExportObject(record, { generatedAt, datasetRoot = "datasets", databaseSnapshot = null }) {
  const { product, specifications, engineering, datasets, completeness, database } = record;
  return {
    format: EXPORT_FORMAT.id,
    format_version: EXPORT_FORMAT.version,
    generated_at: generatedAt,
    generator: "Sound Proof Speaker Data Library (read-only)",
    conflict_policy: "Where sources state different values, every value is preserved under its source. The library selects none of them. The sound_proof_engineering_values section states which pathway each calculation reads.",
    product: {
      key: product.key,
      name: product.name,
      category: product.category,
      roles: product.roles,
      selector_variants: product.variants.map((v) => ({ key: v.key, label: v.entry.label, role: v.entry.category, hidden_from_selectors: Boolean(v.entry.hiddenFromSelector) })),
    },
    data_status: completeness,
    specifications: specifications.map((f) => ({
      id: f.id, label: f.label, unit: f.unit || null, group: f.group, status: f.status, evidence_class: f.evidence, reason_not_held: f.reason,
      candidates: f.candidates.map((c) => ({ ...sourceView(c.source), value: c.value, evidence_class: c.evidence, role: c.role, variant: c.variant, note: c.note })),
    })),
    sound_proof_engineering_values: {
      calculation_authority: engineering.authority,
      pathway_comparison: engineering.comparison,
      pathways: engineering.pathways.map((p) => ({
        id: p.id, label: p.label, status: p.status, summary: p.summary, ...sourceView(Object.keys(SOURCES).find((k) => SOURCES[k] === p.source)),
        consumed_by_calculations: p.source.consumed, used_by: p.source.usedBy,
        entries: p.entries, lookups: p.lookups || null, lookup_note: p.lookupNote || null,
      })),
    },
    datasets: datasets.map((d) => ({
      id: d.id, label: d.label, group: d.group, availability: d.availability, evidence_class: d.evidence,
      details: d.details, reason_not_held: d.reason || null,
      package_path: d.availability === "available" ? datasetPackagePath(datasetRoot, d) : null,
    })),
    database_record: database.product ? { product: database.product, current_specification_id: database.spec?.id || null, specifications: database.allSpecs } : null,
    database_snapshot: databaseSnapshot,
    calculation_methodology: METHODOLOGY,
    evidence_classes: EVIDENCE_CLASSES,
    sources: SOURCES,
  };
}

export function specificationsCsv(record) {
  const header = ["product_key", "parameter_id", "parameter", "unit", "status", "source_id", "source", "role", "variant", "value", "evidence_class", "note"];
  const rows = [];
  for (const f of record.specifications) {
    if (!f.candidates.length) rows.push([record.product.key, f.id, f.label, f.unit, f.status, "", "", "", "", "", "unavailable", f.reason]);
    for (const c of f.candidates) {
      rows.push([record.product.key, f.id, f.label, f.unit, f.status, c.source, SOURCES[c.source]?.label, c.role, c.variant, c.value, c.evidence, c.note]);
    }
  }
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

export function productReadme(record, generatedAt) {
  const c = record.completeness;
  return [
    `# ${record.product.name} — engineering package`,
    "",
    `Generated ${generatedAt} by the Sound Proof Speaker Data Library. Format \`${EXPORT_FORMAT.id}\` version ${EXPORT_FORMAT.version}.`,
    "",
    "## Contents",
    "- `product.json`: the complete record: specifications with every source's value, effective engineering values, dataset descriptors, database record, methodology and provenance.",
    "- `specifications.csv`: one row per source value. Several rows for one parameter mean the sources state several values.",
    "- `methodology.md`: how Sound Proof's calculations use these values.",
    "- `datasets/<dataset>/csv`: measured or engineering data as CSV. `original/`: files exactly as stored in Sound Proof. `derived/`: quantities calculated by the library.",
    "",
    "## Reading the data",
    "- Units are stated per parameter. Frequencies are in Hz, levels in dB, angles in degrees, lengths in mm.",
    "- Every value has an evidence class: " + Object.entries(EVIDENCE_CLASSES).map(([k, v]) => `\`${k}\` (${v.label})`).join(", ") + ".",
    "- **Conflicts are not resolved.** Where sources disagree, each value is listed with its source. `sound_proof_engineering_values` states which pathway each calculation reads.",
    "- Missing data is listed as missing. Nothing has been generated to fill a gap.",
    "",
    "## This product",
    `- ${c.fields} parameters: ${c.available} with data, ${c.missing} missing, ${c.conflicting} conflicting, ${c.role_specific} role-specific.`,
    `- ${c.datasets_available} datasets held (${c.datasets_measured} measured); ${c.datasets_unavailable} not held.`,
    "",
  ].join("\n");
}

/** Adds one dataset's files to the zip once. `written` prevents shared datasets repeating. */
async function addDatasetFiles(zip, datasetRoot, datasetId, descriptors, written) {
  if (written.has(datasetId)) return;
  written.add(datasetId);
  const base = `${datasetRoot}/${datasetId}`;
  for (const d of descriptors) {
    for (const file of d.files()) zip.file(`${base}/${file.folder}/${file.name}`, file.content);
  }
  const originals = await loadOriginalDatasetFiles(datasetId);
  for (const file of originals) zip.file(`${base}/original/${file.path}`, file.content);
  zip.file(`${base}/dataset.json`, JSON.stringify({
    dataset_id: datasetId,
    original_files_included: originals.length,
    original_files_note: originals.length
      ? "Files exactly as stored in Sound Proof (converted per-angle JSON). The original PAS/FRD measurement files are not held by Sound Proof."
      : "Sound Proof holds no original measurement files for this dataset.",
    descriptors: descriptors.map((d) => ({ id: d.id, label: d.label, evidence_class: d.evidence, details: d.details })),
  }, null, 2));
}

export async function addDatasets(zip, record, { datasetRoot, written }) {
  const byDataset = new Map();
  for (const d of record.datasets.filter((x) => x.availability === "available")) {
    if (!byDataset.has(d.datasetId)) byDataset.set(d.datasetId, []);
    byDataset.get(d.datasetId).push(d);
  }
  for (const [datasetId, descriptors] of byDataset) await addDatasetFiles(zip, datasetRoot, datasetId, descriptors, written);
}

export async function buildProductZip(record, { generatedAt, databaseSnapshot }) {
  const zip = new JSZip();
  const root = zip.folder(`${record.product.key}-engineering-package`);
  root.file("product.json", JSON.stringify(productExportObject(record, { generatedAt, datasetRoot: "datasets", databaseSnapshot }), null, 2));
  root.file("specifications.csv", specificationsCsv(record));
  root.file("README.md", productReadme(record, generatedAt));
  root.file("methodology.md", methodologyMarkdown());
  await addDatasets(root, record, { datasetRoot: "datasets", written: new Set() });
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export async function buildDatasetsZip(record, { generatedAt }) {
  const zip = new JSZip();
  const root = zip.folder(`${record.product.key}-datasets`);
  const available = record.datasets.filter((d) => d.availability === "available");
  root.file("datasets-index.json", JSON.stringify({
    format: EXPORT_FORMAT.id, format_version: EXPORT_FORMAT.version, generated_at: generatedAt, product: record.product.name,
    datasets: record.datasets.map((d) => ({ id: d.id, label: d.label, availability: d.availability, evidence_class: d.evidence, reason_not_held: d.reason || null })),
  }, null, 2));
  await addDatasets(root, { ...record, datasets: available }, { datasetRoot: "datasets", written: new Set() });
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}