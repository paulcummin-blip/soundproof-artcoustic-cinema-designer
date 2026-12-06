// stage2EvidenceCodec.js
// ADI-STORAGE-01: lossless transport of the Stage 2 raw-transfer evidence.
// JSON -> gzip -> base64 on the way to the server, and the reverse (with the
// server-reported SHA-256 and sizes verified) on the way back. No value is
// rounded, resampled or dropped: decode(encode(x)) is the same JSON as x.

const pipeBytes = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export function bytesToBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256Hex(bytes) {
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const canCompressEvidence = () => typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";

/** @returns {Promise<string>} base64 of the gzip of JSON.stringify(value) */
export async function encodeEvidence(value) {
  const raw = new TextEncoder().encode(JSON.stringify(value));
  return bytesToBase64(await pipeBytes(raw, new CompressionStream("gzip")));
}

/**
 * Verifies and restores a server evidence response. Throws on any mismatch so the
 * caller treats the evidence as unavailable (the cache is rebuilt, never trusted).
 */
export async function decodeEvidence(response) {
  if (!response || response.encoding !== "gzip+base64" || typeof response.payload !== "string") throw new Error("EVIDENCE_FORMAT");
  const stored = base64ToBytes(response.payload);
  if (await sha256Hex(stored) !== response.sha256) throw new Error("EVIDENCE_DIGEST");
  const raw = await pipeBytes(stored, new DecompressionStream("gzip"));
  if (raw.length !== response.raw_bytes) throw new Error("EVIDENCE_LENGTH");
  const value = JSON.parse(new TextDecoder().decode(raw));
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== response.entry_count) throw new Error("EVIDENCE_INCOMPLETE");
  return value;
}