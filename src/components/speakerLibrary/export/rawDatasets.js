// LIBRARY-02 — original dataset files, exactly as stored in the application (byte for byte).
// Loaded lazily, only when an administrator exports, so the files never join a normal page load.

const rawFiles = import.meta.glob(
  [
    "/src/components/data/polar/*/metadata.json",
    "/src/components/data/polar/*/horizontal/*.json",
    "/src/components/data/polar/*/vertical/*.json",
  ],
  { query: "?raw", import: "default" },
);

/** @returns {Promise<Array<{path: string, content: string}>>} paths relative to the dataset folder */
export async function loadOriginalDatasetFiles(datasetId) {
  const prefix = `/src/components/data/polar/${datasetId}/`;
  const matches = Object.keys(rawFiles).filter((p) => p.startsWith(prefix));
  const files = [];
  for (const path of matches.sort()) {
    files.push({ path: path.slice(prefix.length), content: await rawFiles[path]() });
  }
  return files;
}