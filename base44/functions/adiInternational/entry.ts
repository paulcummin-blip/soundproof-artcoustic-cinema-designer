import {createClientFromRequest} from 'npm:@base44/sdk@0.8.52';
import {resolveAccountAccess} from '../../shared/accountAccessAuthority.js';
import {preferences} from '../../shared/international/policy.js';

export default async function(req:Request){
  try{
    const client=createClientFromRequest(req);
    const user=await client.auth.me();
    if(!user?.id)return Response.json({error:'Sign in required'},{status:401});
    const access=await resolveAccountAccess(client,user);
    const {action,projectId,settings,scope}=await req.json();
    const result=await preferences({action,projectId,settings,scope,access,userId:user.id,entities:client.asServiceRole.entities});
    return Response.json(result);
  }catch(e){
    const m=e instanceof Error?e.message:'';
    const status=m==='Forbidden'?403:/^(Invalid |Unknown )/.test(m)?400:500;
    return Response.json({error:status===400?'Check the language and region.':'Language preferences unavailable.'},{status});
  }
}
