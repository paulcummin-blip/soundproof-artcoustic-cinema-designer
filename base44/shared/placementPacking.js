// Only canonical placement buckets. Transfer file bindings, stamps, query
// fields and all evidence used for live selection stay in their native form.
const fields=['one_sub_result','two_sub_result','three_sub_result','four_sub_result','b_result','overall_best'];
const marker='stage2-json-gzip-1';
const max=64*1024*1024;

export async function unpackPlacement(row) {
  const restored={...row};
  let total=0;
  for(const key of fields){
    const v=row[key];
    if(!v?.packing)continue;
    const invalid=()=>new Error('Invalid placement cache bucket');
    if(v.packing!==marker || v.field!==key || !Number.isSafeInteger(v.length) || v.length<=0 ||
      (total+=v.length)>max || !Array.isArray(v.chunks) || !v.chunks.length ||
      v.chunks.length>Math.ceil(v.length/1536))throw invalid();
    const pieces=v.chunks.map(c=>{
      if(typeof c!=='string'||c.length>2048)throw invalid();
      return Uint8Array.from(atob(c),s=>s.charCodeAt(0));
    });
    const reader=new Blob(pieces).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const result=new Uint8Array(v.length);
    let used=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      if(used+value.length>v.length){await reader.cancel();throw invalid();}
      result.set(value,used);used+=value.length;
    }
    if(used!==v.length)throw invalid();
    const decoded=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result));
    if(!decoded||typeof decoded!=='object'||decoded.packing||Array.isArray(decoded))throw invalid();
    restored[key]=decoded;
  }
  return restored;
}

