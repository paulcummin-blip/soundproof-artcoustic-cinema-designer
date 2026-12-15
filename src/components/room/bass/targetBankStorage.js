// Storage only. The completed authority, published
// evidence and report snapshots retain their original representation.
// Older clients see a cache miss, never a partial engineering contract.
const packing = "rp22-json-gzip-v1";
// Bound each private entity string independently. Multiples of three
// keep the encoded pieces independently decodable with no rounding.
// Exact repeated spans (typically whole seat curves) can be much farther
// apart than gzip's 32 KiB window. The table is a reversible text encoding,
// never an acoustic approximation. Brackets inside strings are harmless.
const indexed = 'rp22-spans-gzip-v2';
function indexText(json) {
  const parts=[], seen=new Map();
  let start=0;
  for (let i=0;i<=json.length;i++) {
    if (i!==json.length && json[i]!=='[' && json[i]!==']') continue;
    const piece=json.slice(start,i); start=i;
    if (piece.length<1024) {
      if (typeof parts.at(-1)==='string' && parts.at(-1).length<1024 && !seen.has(parts.at(-1))) parts[parts.length-1]+=piece;
      else parts.push(piece);
    } else if (seen.has(piece)) parts.push(seen.get(piece));
    else { seen.set(piece,parts.length); parts.push(piece); }
    if(parts.length>100000) return json;
  }
  const candidate=JSON.stringify(parts);
  return candidate.length<json.length*0.9 ? candidate : json;
}
function restoreText(encoded, expected) {
  if(!Number.isSafeInteger(expected)||expected<=0||expected>limit)throw Error('Invalid length');
  const parts=JSON.parse(encoded);
  if(!Array.isArray(parts)||parts.length>100000) throw Error('Invalid table');
  let size=0;
  const text=parts.map((v,i)=>{
    const part=typeof v==='string'?v:(Number.isInteger(v)&&v>=0&&v<i?parts[v]:null);
    if(typeof part!=='string'||(size+=part.length)>expected)throw Error('Invalid reference');
    return part;
  }).join('');
  if(size!==expected)throw Error('Incomplete table');
  return text;
}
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
  if (count < 1 || count > 8 || !bank.baseDesignFingerprint || json.length < 1024 * 1024
      || typeof CompressionStream !== "function" || typeof DecompressionStream !== "function") return bank;
  try {
    if(json.length>limit)return bank;
    const source=indexText(json);
    const blob = new Blob([source]);
    if (blob.size > limit) return bank;
    const stream = blob.stream().pipeThrough(new CompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    if (bytes.length * 4 >= blob.size * 3) return bank;
    return { ...(source===json?{packing}:{packing:indexed,originalLength:json.length}), count, length: blob.size, baseDesignFingerprint: bank.baseDesignFingerprint,
      metricSchemaVersion: bank.metricSchemaVersion, chunks: base64(bytes) };
  } catch {
    return bank;
  }
}

export async function decodeTargetBank(stored) {
  if (!stored?.packing) return stored;
  if ((stored.packing !== packing && stored.packing !== indexed) || !Number.isSafeInteger(stored.length) || stored.length <= 0
      || stored.length > limit || !Array.isArray(stored.chunks) || !stored.chunks.length
      || stored.chunks.length > Math.ceil(stored.length / chunkChars)
      || stored.chunks.some(part => typeof part !== "string" || !part.length || part.length > chunkChars)
      || stored.chunks.reduce((n, part) => n + part.length, 0) > stored.length
      || stored.count < 1 || stored.count > 8 || !stored.baseDesignFingerprint) return null;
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
    const source=await new Blob(parts).text();
    const bank = JSON.parse(stored.packing===indexed?restoreText(source,stored.originalLength):source);
    return bank?.baseDesignFingerprint === stored.baseDesignFingerprint
      && bank.metricSchemaVersion === stored.metricSchemaVersion && bank.targets
      && typeof bank.targets === "object" && !Array.isArray(bank.targets)
      && Object.keys(bank.targets).length === stored.count ? bank : null;
  } catch {
    return null;
  }
}
