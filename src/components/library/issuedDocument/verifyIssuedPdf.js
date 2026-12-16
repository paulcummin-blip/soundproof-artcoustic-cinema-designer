// Digest the exact blob handed to the browser, not the signed URL or the
// generation preview. Older files without a checksum retain their normal path.
export async function verifyIssuedPdf(blob, receipt) {
  if (!receipt?.sha256) return null;
  const error=()=>new Error('This copy did not match the issued PDF. Download it again from the Project Library.');
  if (receipt.size!=null && Number(receipt.size)!==blob.size) throw error();
  const bytes=await blob.arrayBuffer();
  if (new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-') throw error();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const sha256=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  if (sha256!==String(receipt.sha256).toLowerCase()) throw error();
  return {sha256,size:bytes.byteLength};
}
