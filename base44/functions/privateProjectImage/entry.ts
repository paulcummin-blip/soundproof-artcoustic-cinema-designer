import {createClientFromRequest} from 'npm:@base44/sdk@0.8.71';
import {resolveAccountAccess} from '../../shared/accountAccessAuthority.js';
import {projectImage} from '../../shared/privateProjectImage.js';
import {loadPrivateBytes,encodePhoto} from '../../shared/privatePhotoRead.js';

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
      load:uri=>loadPrivateBytes(service,uri)});
    if(!result.bytes)return Response.json(result,{headers});
    // Return bytes through the authenticated SDK. No transferable URL.
    return Response.json({reference:result.reference,mime:result.mime,content:encodePhoto(result.bytes)},{headers});
  } catch(e) {
    const status=e.imageStatus || ([401,403,404,429].includes(e.status)?e.status:503);
    return Response.json({error:'Project image unavailable'},{status,headers});
  }
}
