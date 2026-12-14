// Storage only. Single-target seeds, the completed authority, published
// evidence and report snapshots retain their original representation.
// Older clients see a cache miss, never a partial engineering contract.
const packing = "rp22-json-gzip-v1";
// Bound each private entity string independently. Multiples of three
// keep the encoded pieces independently decodable with no rounding.
const chunkChars = 2048;
const blockBytes = chunkChars / 4 * 3;
const limit = 64 * 1024 * 1024;
function base64(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += blockBytes) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + blockBytes))));
  }
  return parts;
}

export async function encodeTargetBank(bank, json = JSON.stringify(bank)) {
  const count = Object.keys(bank?.targets || {}).length;
  if (count < 2 || count > 8 || !bank.baseDesignFingerprint || json.length < 1024 * 1024
      || typeof CompressionStream !== "function" || typeof DecompressionStream !== "function") return bank;
  try {
    const blob = new Blob([json]);
    if (blob.size > limit) return bank;
    const stream = blob.stream().pipeThrough(new CompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    if (bytes.length * 4 >= blob.size * 3) return bank;
    return { packing, count, length: blob.size, baseDesignFingerprint: bank.baseDesignFingerprint,
      metricSchemaVersion: bank.metricSchemaVersion, chunks: base64(bytes) };
  } catch {
    return bank;
  }
}

export async function decodeTargetBank(stored) {
  if (!stored?.packing) return stored;
  if (stored.packing !== packing || !Number.isSafeInteger(stored.length) || stored.length <= 0
      || stored.length > limit || !Array.isArray(stored.chunks) || !stored.chunks.length
      || stored.chunks.length > Math.ceil(stored.length / chunkChars)
      || stored.chunks.some(part => typeof part !== "string" || !part.length || part.length > chunkChars)
      || stored.chunks.reduce((n, part) => n + part.length, 0) > stored.length
      || stored.count < 2 || stored.count > 8 || !stored.baseDesignFingerprint) return null;
  try {
    const bytes = stored.chunks.map(part => {
      const binary = atob(part);
      const chunk = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) chunk[i] = binary.charCodeAt(i);
      return chunk;
    });
    const reader = new Blob(bytes).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const parts = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > stored.length) { await reader.cancel(); return null; }
      parts.push(value);
    }
    // End-of-stream checks the gzip checksum. Never accept a prefix.
    if (size !== stored.length) return null;
    const bank = JSON.parse(await new Blob(parts).text());
    return bank?.baseDesignFingerprint === stored.baseDesignFingerprint
      && bank.metricSchemaVersion === stored.metricSchemaVersion && bank.targets
      && typeof bank.targets === "object" && !Array.isArray(bank.targets)
      && Object.keys(bank.targets).length === stored.count ? bank : null;
  } catch {
    return null;
  }
}
