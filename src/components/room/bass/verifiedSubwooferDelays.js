// Effective source delays are captured in the completed bass contract.
// No recalculation, no reuse of provisional/saved raw delays.
import {canonicalProductId} from '@/components/models/speakers/registry';
import {deriveSubWallOrientation} from '@/components/room/rv/utils/subWallOrientation';
import { bassInputAdapter,getCabinetWidthM,getCabinetDepthM } from '@/components/utils/subwooferInstanceMigration';
import { hasDrawableSubwooferModel } from '@/components/utils/subwooferDrawingAuthority';
import { subwooferDisplayLabel } from '@/components/utils/subwooferDisplayLabel';

export function verifiedSubwooferDelays({authority,fingerprint,instances,roomDims}) {
  const contract=authority?.contract;
  if(authority?.authoritative!==true||!fingerprint||authority.currentFingerprint!==fingerprint||contract?.job?.resultFingerprint!==fingerprint)return null;
  const sourceLayout=contract.roomResponse?.sourceLayout;
  const sources=bassInputAdapter(instances);
  if(!sources.length||sourceLayout?.count!==sources.length||sourceLayout.positions?.length!==sources.length)return null;
  const rows=[];
  const wallOf=s=>deriveSubWallOrientation({x:s.x,y:s.y,widthM:roomDims.widthM,lengthM:roomDims.lengthM,
    subWidthM:getCabinetWidthM(s.model,s.orientation),subDepthM:getCabinetDepthM(s.model)}).wall;
  const positions=sources.map(s=>({s,wall:wallOf(s)}));
  for(const [index,s] of sources.entries()){
    if(!hasDrawableSubwooferModel(s.model,s.orientation))return null;
    const matches=sourceLayout.positions.filter(p=>p.id===s.id);
    const p=matches[0];
    if(matches.length!==1||!p.modelKey||canonicalProductId(p.modelKey)!==canonicalProductId(s.model)||!Number.isFinite(p.delayMs)||!['x','y','z'].every(k=>Number.isFinite(p[k])&&Math.abs(p[k]-s[k])<.001))return null;
    const wall=wallOf(s),sideWall=wall==='left'||wall==='right';
    const along=sideWall?'y':'x';
    const siblings=positions.filter(p=>p.wall===wall).map(p=>p.s).sort((a,b)=>a[along]-b[along]);
    const ordinal=siblings.findIndex(i=>i.id===s.id)+1;
    const region=wall?wall[0].toUpperCase()+wall.slice(1)+' wall':(s.y<roomDims.lengthM/2?'Front':'Rear')+' interior';
    const location=region+(siblings.length>1?' · '+ordinal+' from '+(sideWall?'screen':'left'):'');
    rows.push({id:s.id,label:'Sub '+(index+1)+' · '+subwooferDisplayLabel(s.model),location,ms:p.delayMs,cm:p.delayMs*34.3});
  }
  return rows;
}
