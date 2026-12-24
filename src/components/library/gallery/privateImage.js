export const privatePhoto = value => typeof value==='string' && value.startsWith('sp-photo:');
const fail=()=>{throw Error('A private project photograph could not be verified. Reopen the Project Library and try again.');};
export async function uploadPhoto(api,project_id,file){
  const result=await api.functions.invoke('privateProjectImage',{action:'upload',project_id,file});
  const ref=result?.data?.reference;
  if(!/^sp-photo:[0-9a-f]{24}\.(jpeg|png|gif|webp|avif)$/.test(ref))fail();
  return ref;
}
export async function readPhoto(api,row){
  if(!row?.id||!row.project_id||!privatePhoto(row.file_url))fail();
  const {data}=await api.functions.invoke('privateProjectImage',{
    action:'read',project_id:row.project_id,asset_id:row.id
  });
  if(!data?.content||data.reference!==row.file_url||!/^image\/(jpeg|png|webp|gif|avif)$/.test(data.mime))fail();
  return new Blob([Uint8Array.from(atob(data.content),c=>c.charCodeAt(0))],{type:data.mime});
}
// Only these view copies carry local URLs. The stable reference remains in storage.
export async function displayPhotos(api,projectId,rows){
  const items=rows.slice();
  let cursor=0;
  async function next(){
    while(cursor<items.length){
      const i=cursor++,row=rows[i];
      if(!privatePhoto(row.file_url))continue;
      if(row.project_id!==projectId)fail();
      const file_url=URL.createObjectURL(await readPhoto(api,row));
      items[i]={...row,file_url,privateReference:row.file_url};
    }
  }
  const done=await Promise.allSettled([next(),next()]);
  if(done.some(r=>r.status==='rejected')){releasePhotos(items);fail();}
  return items;
}
export function releasePhotos(items){
  for(const item of items||[])if(item.privateReference && item.file_url?.startsWith('blob:'))URL.revokeObjectURL(item.file_url);
}
export function resolvePhotoLayout(layout,photos){
  for(const entry of Object.values(layout)){
    if(!entry || entry.source!=='project' || !entry.id)continue;
    const asset=photos.find(row=>row.id===entry.id);
    if(!asset?.file_url || privatePhoto(asset.file_url))fail();
    // Includes edits saved before an image moved into private storage.
    entry.url=asset.file_url;
  }
  return layout;
}
