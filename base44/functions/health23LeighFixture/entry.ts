import {createClientFromRequest} from 'npm:@base44/sdk@0.8.40';
import {resolveAccountAccess} from '../../shared/accountAccessAuthority.js';
import {resolvesSelection} from '../../shared/publicationSelectionIdentity.js';
export default async function(req){
 const api=createClientFromRequest(req), user=await api.auth.me();
 if(!user || !(await resolveAccountAccess(api,user)).isMasterAdmin)return Response.json({error:'denied'},{status:403});
 const P='6b2c6dab3629e02b9abacbbc', V='6b2c6da93629e02b9abacb21', C='6b2c6dad3629e02b9abacc08',A='6b2c6dab3629e02b9abacbc6', B='6b2c6dab3629e02b9abacbbd', F='eng:v1:bb38781c74781276';
 const b=await req.json();
 if(b.projectId!==P||b.versionId!==V)return Response.json({error:'scope'},{status:403});
 const e=api.asServiceRole.entities;
 const [p,v,c]=await Promise.all([e.Project.get(P),e.ProjectVersion.get(V),e.ProjectAnalysisCache.get(C)]);
 const pub=c.engineering_publications?.[F];
 if(p.id!==P||p.created_date!=='2026-12-24T00:56:11.555000'||p.account_id!==A||v.account_id!==A||v.project_id!==P||v.id!==V||v.published_fingerprint!==F||c.id!==C||![A,B].includes(c.account_id)||!resolvesSelection(p,v,{...c,account_id:A},pub))return Response.json({result:'refused'});
 const fp=pub?.provenance?.bass_fingerprint, contract=c.completed_by_fingerprint?.[fp];
 if(c.account_id!==A||c.project_id!==P||c.version_id!==V||!fp||fp!==c.current_fingerprint||contract?.job?.resultFingerprint!==fp||pub?.bass_evidence?.fingerprint!==fp||!contract.metricPublication||!['complete','uncalculated'].includes(c.status))return Response.json({result:'Refused'});
 if(c.status==='uncalculated')await e.ProjectAnalysisCache.updateMany({id:C,project_id:P,version_id:V,account_id:A,updated_date:c.updated_date,status:'uncalculated',current_fingerprint:fp},{$set:{status:'complete'}});
 const after=await e.ProjectAnalysisCache.get(C);
 const {status,updated_date,...old}=c;
 const {status:a,updated_date:t,...now}=after;
 const ok=a==='complete'&&resolvesSelection(p,v,after,after.engineering_publications?.[F])&&JSON.stringify(old)===JSON.stringify(now);
 return Response.json({result:ok?'Verified':'Check record'});
}
