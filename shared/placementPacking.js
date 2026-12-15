// Only canonical placement buckets. Transfer file bindings, stamps, query
// fields and all evidence used for live selection stay in their native form.
const fields=['one_sub_result','two_sub_result','three_sub_result','four_sub_result','b_result','overall_best'];
// Keep in sync with the server decoder. Round-trip coverage in db-efficiency.
const marker='stage2-json-gzip-1';
const max=64*1024*1024;

export async function packPlacement(row) {
  if (typeof CompressionStream!=='function' || typeof DecompressionStream!=='function') return row;
  const packed={...row};
  let total=0;
  for (const key of fields) {
    const value=row[key];
    if (!value || value.packing || typeof value!=='object') continue;
    const json=JSON.stringify(value);
    if (json.length<65536) continue;
    const blob=new Blob([json]);
    total+=blob.size;
    if(total>max) return row;
    const bytes=new Uint8Array(await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    if(bytes.length*4>=blob.size*3)continue;
    const chunks=[];
    for(let i=0;i<bytes.length;i+=1536) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+1536))));
    packed[key]={packing:marker,field:key,length:blob.size,chunks};
  }
  return packed;
}
