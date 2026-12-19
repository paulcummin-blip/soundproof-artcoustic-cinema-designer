import { useState } from "react";
import { buildProductRecord } from "../model/buildProductRecord";
import { fetchLibraryRecords, describeFetchError } from "../export/fetchRecords";
import { downloadBlob, jsonBlob, dateStamp } from "../export/download";
import { buildDatasetsZip, buildProductZip, productExportObject } from "../export/productExport";
import { buildLibraryZip, snapshotOf } from "../export/libraryExport";

// Every export first reads the Speaker Database through the administrator-only backend
// function. If that authorisation fails, nothing is built or downloaded.
export function useExports({ sources, products }) {
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  const run = async (kind, task) => {
    setBusy(kind);
    setMessage(null);
    try {
      await task();
      setMessage({ ok: true, text: "Export downloaded." });
    } catch (error) {
      setMessage({ ok: false, text: `Export not created. ${describeFetchError(error)}` });
    } finally {
      setBusy(null);
    }
  };

  const productTask = (product, build) => async () => {
    const db = await fetchLibraryRecords();
    const generatedAt = new Date().toISOString();
    const record = buildProductRecord(product, sources, db);
    await build({ record, generatedAt, databaseSnapshot: snapshotOf(db) });
  };

  return {
    busy,
    message,
    exportJson: (product) => run("json", productTask(product, ({ record, generatedAt, databaseSnapshot }) => {
      downloadBlob(jsonBlob(productExportObject(record, { generatedAt, datasetRoot: "datasets", databaseSnapshot })), `artcoustic-${product.key}-v1-${dateStamp(generatedAt)}.json`);
    })),
    exportPackage: (product) => run("zip", productTask(product, async ({ record, generatedAt, databaseSnapshot }) => {
      downloadBlob(await buildProductZip(record, { generatedAt, databaseSnapshot }), `artcoustic-${product.key}-engineering-package-v1-${dateStamp(generatedAt)}.zip`);
    })),
    exportDatasets: (product) => run("datasets", productTask(product, async ({ record, generatedAt }) => {
      downloadBlob(await buildDatasetsZip(record, { generatedAt }), `artcoustic-${product.key}-datasets-v1-${dateStamp(generatedAt)}.zip`);
    })),
    exportLibrary: () => run("library", async () => {
      const db = await fetchLibraryRecords();
      const generatedAt = new Date().toISOString();
      downloadBlob(await buildLibraryZip(products, sources, db, { generatedAt }), `artcoustic-speaker-library-v1-${dateStamp(generatedAt)}.zip`);
    }),
  };
}