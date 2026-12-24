import {types,bad,id,rows,mediaType,boundPhoto} from './privatePhotoRead.js';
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
  return boundPhoto(service,project,asset,load);
}
