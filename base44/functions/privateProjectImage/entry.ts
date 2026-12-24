import {createClientFromRequest} from 'npm:@base44/sdk@0.8.71';
import {resolveAccountAccess} from '../../shared/accountAccessAuthority.js';
import {projectImage} from '../../shared/privateProjectImage.js';

const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export default async function(req) {
  try {
    const api=createClientFromRequest(req);
    const user=await api.auth.me();
    if(!user)return Response.json({error:'Sign in required'},{status:401,headers});
    const access=await resolveAccountAccess(api,user);
    const service=api.asServiceRole;
    const multipart=req.headers.get('content-type')?.includes('multipart/form-data');
    const form=multipart?await req.formData():null;
    const body=form?Object.fromEntries(form.entries()):await req.json();
    const result=await projectImage({access,caller:api.entities,service,body,file:form?.get('file'),
      load:async uri=>{
        const {signed_url}=await service.integrations.Core.CreateFileSignedUrl({file_uri:uri,expires_in:60});
        const response=await fetch(signed_url,{signal:AbortSignal.timeout(30000),cache:'no-store'});
        if(!response.ok)throw Error();
        return new Uint8Array(await response.arrayBuffer());
      }});
    if(!result.bytes)return Response.json(result,{headers});
    // Return bytes through the authenticated SDK. No transferable URL.
    const bytes=result.bytes;
    let binary='';
    for(let offset=0;offset<bytes.length;offset+=16384)
      binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
    return Response.json({reference:result.reference,mime:result.mime,content:btoa(binary)},{headers});
  } catch(e) {
    const status=e.imageStatus || ([401,403,404,429].includes(e.status)?e.status:503);
    return Response.json({error:'Project image unavailable'},{status,headers});
  }
}
