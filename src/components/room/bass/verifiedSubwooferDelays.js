// Effective source delays are captured in the completed bass contract.
// No recalculation, no reuse of provisional/saved raw delays.
import { bassInputAdapter } from '@/components/utils/subwooferInstanceMigration';
import { hasDrawableSubwooferModel } from '@/components/utils/subwooferDrawingAuthority';
import { subwooferDisplayLabel } from '@/components/utils/subwooferDisplayLabel';

export function verifiedSubwooferDelays({authority,fingerprint,instances,roomDims}) {
  const contract=authority?.contract;
  if(authority?.authoritative!==true||!fingerprint||authority.currentFingerprint!==fingerprint||contract?.job?.resultFingerprint!==fingerprint)return null;
  const sourceLayout=contract.roomResponse?.sourceLayout;
  const sources=bassInputAdapter(instances);
  if(!sources.length||sourceLayout?.count!==sources.length||sourceLayout.positions?.length!==sources.length)return null;
  const rows=[];
  for(const [index,s] of sources.entries()){
    if(!hasDrawableSubwooferModel(s.model,s.orientation))return null;
    const matches=sourceLayout.positions.filter(p=>p.id===s.id);
    const p=matches[0];
    if(matches.length!==1||!Number.isFinite(p.delayMs)||!['x','y','z'].every(k=>Number.isFinite(p[k])&&Math.abs(p[k]-s[k])<.001))return null;
    const location=s.y<roomDims.lengthM/2?'Front':'Rear';
    const side=Math.abs(s.x-roomDims.widthM/2)<.01?'centre':s.x<roomDims.widthM/2?'left':'right';
    rows.push({id:s.id,label:'Sub '+(index+1)+' · '+subwooferDisplayLabel(s.model),location:location+' '+side,ms:p.delayMs,cm:p.delayMs*34.3});
  }
  return rows;
}
