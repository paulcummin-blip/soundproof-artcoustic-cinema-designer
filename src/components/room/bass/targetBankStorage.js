// Storage only. Single-target seeds, the completed authority, published
// evidence and report snapshots retain their original representation.
// Older clients see a cache miss, never a partial engineering contract.
const packing = "rp22-json-gzip-v1";
const limit = 64 * 1024 * 1024;
function base64(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 24576) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  }
  return parts.join("");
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
      metricSchemaVersion: bank.metricSchemaVersion, data: base64(bytes) };
  } catch {
    return bank;
  }
}

export async function decodeTargetBank(stored) {
  if (!stored?.packing) return stored;
  if (stored.packing !== packing || !Number.isSafeInteger(stored.length) || stored.length <= 0
      || stored.length > limit || typeof stored.data !== "string" || stored.data.length > stored.length
      || stored.count < 2 || stored.count > 8 || !stored.baseDesignFingerprint) return null;
  try {
    const bytes = Uint8Array.from(atob(stored.data), c => c.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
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
