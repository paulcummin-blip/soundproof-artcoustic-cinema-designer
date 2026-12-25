// Storage addresses and signed links never enter a dealer-editable record.
const types = { jpeg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif', avif:'image/avif' };
const bad = status => {throw Object.assign(new Error('Image unavailable'),{imageStatus:status});};
const id = s => typeof s==='string' && /^[a-f0-9]{24}$/.test(s);
const rows = page => Array.isArray(page) ? page : page?.items;
export function mediaType(bytes) {
  const str=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
  if(str(0,3)==='\xff\xd8\xff')return 'jpeg';
  if(str(0,8)==='\x89PNG\r\n\x1a\n')return 'png';
  if(str(0,4)==='RIFF' && str(8,4)==='WEBP')return 'webp';
  if(['GIF87a','GIF89a'].includes(str(0,6)))return 'gif';
  if(['ftypavif','ftypavis'].includes(str(4,8)))return 'avif';
  return null;
}
export async function boundPhoto(service,project,asset,load){
  const projectId=project.id,owner={project_id:projectId,account_id:project.account_id};
  if(!id(projectId)||!owner.account_id||!id(asset?.id)||asset.project_id!==projectId||
    asset.account_id!==owner.account_id||asset.artcoustic_library_id||asset.archived)bad(404);
  const bindings=service.entities.PrivateProjectImage;
  const match=/^sp-photo:([a-f0-9]{24})\.(jpeg|png|webp|gif|avif)$/.exec(asset.file_url);
  if(!match)bad(404);
  const result=rows(await bindings.filter({...owner,id:match[1]},'-created_date',2));
  const receipt=result?.length===1 && result[0];
  if(!receipt?.file_uri || receipt.id!==match[1] || receipt.project_id!==projectId ||
    receipt.account_id!==owner.account_id || receipt.mime!==types[match[2]])bad(404);
  const bytes=await load(receipt.file_uri);
  if(bytes.length!==receipt.size || mediaType(bytes)!==match[2])bad(502);
  return {bytes,mime:receipt.mime,reference:asset.file_url};
}

export async function loadPrivateBytes(service,uri){
  const {signed_url}=await service.integrations.Core.CreateFileSignedUrl({file_uri:uri,expires_in:60});
  const response=await fetch(signed_url,{signal:AbortSignal.timeout(30000),cache:'no-store'});
  if(!response.ok)bad(502);
  return new Uint8Array(await response.arrayBuffer());
}

export function encodePhoto(bytes){
  let binary='';
  for(let offset=0;offset<bytes.length;offset+=16384)
    binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
  return btoa(binary);
}

export async function writerImage(service,project,asset){
  const image=await boundPhoto(service,project,asset,uri=>loadPrivateBytes(service,uri));
  return 'data:'+image.mime+';base64,'+encodePhoto(image.bytes);
}

// Resolve only the report's eligible, caller-visible rows at the provider boundary.
// Keep writer identity, prompts and evidence independent of temporary file access.
export function withPrivatePhotos(invoke,readPrivatePhoto,project,assets,versionId){
  if(!invoke)return invoke;
  const privateRef=ref=>typeof ref==='string' && ref.startsWith('sp-photo:');
  const send=async request=>{
    if(!request?.file_urls?.some(privateRef))return invoke(request);
    const file_urls=await Promise.all(request.file_urls.map(async ref=>{
      if(!privateRef(ref))return ref;
      const asset=assets.find(row=>row.file_url===ref && row.project_id===project.id &&
        row.account_id===project.account_id && !row.archived && !row.artcoustic_library_id &&
        row.usage!=='do_not_use' && (row.scope!=='version'||row.version_id===versionId));
      if(!asset||!readPrivatePhoto)bad(404);
      return readPrivatePhoto(project,asset);
    }));
    return invoke({...request,file_urls});
  };
  return Object.assign(send,invoke);
}
export {types,bad,id,rows};

// Privileged reviewers may see several dealers. Only the parent project's rows
// may influence a document. Check again after reading, including pinned readers.
export function ownedDocumentPhotos(assets,projectId,accountId,versionIds){
  if(!projectId || !accountId)return [];
  return assets.filter(asset=>asset?.project_id===projectId && asset.account_id===accountId &&
    (asset.scope!=='version' || (!!asset.version_id && versionIds.includes(asset.version_id))));
}

export async function readReportPhotos(entities,project,versionId){
  if(!project?.id || !project.account_id || !versionId)return [];
  const page=await entities.ProposalAsset.filter({
    project_id:project.id,account_id:project.account_id
  },{limit:100}).catch(()=>null);
  const assets=rows(page);
  return ownedDocumentPhotos(Array.isArray(assets)?assets:[],project.id,project.account_id,[versionId]);
}
