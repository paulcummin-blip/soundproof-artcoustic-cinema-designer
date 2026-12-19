// LIBRARY-02 — complete loudspeaker and subwoofer library export (one ZIP).

import JSZip from "jszip";
import { EXPORT_FORMAT } from "../model/vocabulary";
import { buildProductRecord } from "../model/buildProductRecord";
import { methodologyMarkdown } from "./methodology";
import { addDatasets, productExportObject, productReadme, specificationsCsv } from "./productExport";

const csvCell = (v) => {
  const text = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function snapshotOf(db) {
  return db ? { generated_at: db.generated_at, counts: db.counts } : null;
}

export async function buildLibraryZip(products, sources, db, { generatedAt }) {
  const zip = new JSZip();
  const root = zip.folder("artcoustic-speaker-library");
  const written = new Set();
  const snapshot = snapshotOf(db);
  const manifestProducts = [];
  const datasetsListed = new Map();

  for (const product of products) {
    const record = buildProductRecord(product, sources, db);
    const dir = `products/${product.key}`;
    root.file(`${dir}/product.json`, JSON.stringify(productExportObject(record, { generatedAt, datasetRoot: "../../datasets", databaseSnapshot: snapshot }), null, 2));
    root.file(`${dir}/specifications.csv`, specificationsCsv(record));
    root.file(`${dir}/README.md`, productReadme(record, generatedAt));
    await addDatasets(root, record, { datasetRoot: "datasets", written });
    record.datasets.filter((d) => d.availability === "available").forEach((d) => {
      if (!datasetsListed.has(d.datasetId)) datasetsListed.set(d.datasetId, { dataset_id: d.datasetId, path: `datasets/${d.datasetId}`, evidence_classes: new Set() });
      datasetsListed.get(d.datasetId).evidence_classes.add(d.evidence);
    });
    manifestProducts.push({
      key: product.key, name: product.name, category: product.category, roles: product.roles,
      path: dir, data_status: record.completeness,
    });
  }

  root.file("library-manifest.json", JSON.stringify({
    format: EXPORT_FORMAT.id,
    format_version: EXPORT_FORMAT.version,
    generated_at: generatedAt,
    generator: "Sound Proof Speaker Data Library (read-only)",
    product_count: manifestProducts.length,
    database_snapshot: snapshot,
    conflict_policy: "Competing source values are preserved in each product.json. No conflict has been resolved by the library.",
    products: manifestProducts,
    datasets: [...datasetsListed.values()].map((d) => ({ ...d, evidence_classes: [...d.evidence_classes] })),
  }, null, 2));

  const header = ["key", "name", "category", "roles", "parameters", "with_data", "missing", "conflicting", "role_specific", "datasets_held", "datasets_measured"];
  const rows = manifestProducts.map((p) => [p.key, p.name, p.category, p.roles.join("|"), p.data_status.fields, p.data_status.available,
    p.data_status.missing, p.data_status.conflicting, p.data_status.role_specific, p.data_status.datasets_available, p.data_status.datasets_measured]);
  root.file("library-index.csv", [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n");
  root.file("methodology.md", methodologyMarkdown());
  root.file("README.md", [
    "# Artcoustic Speaker Data Library",
    "",
    `Generated ${generatedAt}. Format \`${EXPORT_FORMAT.id}\` version ${EXPORT_FORMAT.version}.`,
    "",
    "- `library-manifest.json` and `library-index.csv`: every product with its data status.",
    "- `products/<key>/`: `product.json` (every source's value, effective engineering values, dataset descriptors, provenance), `specifications.csv`, `README.md`.",
    "- `datasets/<dataset>/`: measured and engineering datasets, shared datasets held once. `csv/`, `original/` and `derived/` are kept apart.",
    "- `methodology.md`: how Sound Proof's calculations use these values.",
    "",
    "Where sources disagree both values are kept. Missing data is listed as missing. Nothing has been generated to fill a gap.",
    "",
  ].join("\n"));

  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}