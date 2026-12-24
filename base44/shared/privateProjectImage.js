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
export async function projectImage({caller,service,access,body,file,load}) {
  const projectId=body?.project_id;
  if(!access?.allowed || !access.capabilities?.soundProof || !id(projectId))bad(403);
  const project=await caller.Project.get(projectId);
  if(project?.id!==projectId || !project.account_id ||
    (!access.isMasterAdmin && access.account?.id!==project.account_id))bad(404);
  const owner={project_id:projectId,account_id:project.account_id};
  const bindings=service.entities.PrivateProjectImage;
  if(body.action==='upload'){
    if(!file?.size || typeof file.slice!=='function')bad(400);
    const ext=mediaType(new Uint8Array(await file.slice(0,16).arrayBuffer()));
    if(!ext || types[ext]!==file.type)bad(415);
    const uploaded=await service.integrations.Core.UploadPrivateFile({
      file:new File([file],crypto.randomUUID()+'.'+ext,{type:types[ext]})
    });
    if(!uploaded?.file_uri || /^https?:/i.test(uploaded.file_uri))bad(502);
    const row=await bindings.create({...owner,file_uri:uploaded.file_uri,mime:types[ext],size:file.size});
    if(!id(row?.id))bad(502);
    return {reference:'sp-photo:'+row.id+'.'+ext};
  }
  if(body.action!=='read'||!id(body.asset_id))bad(400);
  const assets=rows(await caller.ProposalAsset.filter({...owner,id:body.asset_id},'-created_date',2));
  const asset=assets?.length===1 && assets[0];
  if(!asset || asset.id!==body.asset_id || asset.project_id!==projectId ||
      asset.account_id!==owner.account_id || asset.artcoustic_library_id || asset.archived)bad(404);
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
