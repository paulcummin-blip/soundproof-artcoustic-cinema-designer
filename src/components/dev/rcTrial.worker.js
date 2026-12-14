import {evaluateStage2Placement as place,evaluateStage2ConfirmationWithTuning as confirm} from '@/components/room/bass/stage2/stage2CanonicalEvaluation';
let raw,model,cache=new Map(),placements=0;
const inp={
 roomDims:{widthM:6,lengthM:8,heightM:3},rspPosition:{x:3,y:4.13533734649373,z:1.2},
 seatingPositions:[0,1].flatMap(r=>[0,1,2,3,4].map(c=>({id:'seat-r'+(r+1)+'-c'+(c+1),x:3+(c-2)*.6,y:4.13533734649373+1.8*r,z:r?1.6:1.2,rowNumber:r+1,priority:!r&&c>0&&c<4?'primary':'secondary',isPrimary:!r&&c>0&&c<4}))),
 amplifierPowerPerSubW:1000,subwooferBottomHeightM:0,frontOrientation:'vertical',rearOrientation:'vertical',
 finalist:{id:'C',familyId:'F',sources:[[.08389339665100044,.018125],[.9161066033489996,.018125],[.15,.981875],[.85,.981875]].map(([xNorm,yNorm])=>({xNorm,yNorm,coordinateSpace:'cabinet_centre'}))}
};
const tuning=[0,1,2,3].map(sourceIndex=>({sourceIndex,gainDb:sourceIndex<2?0:-.5,delayMs:sourceIndex<2?3:3.75,polarity:1,phaseControlDeg:sourceIndex<2?60:135}));
self.onmessage=({data:{product,level}})=>{
 const start=performance.now();
 try{
  if(product!==model){
    const next=place({...inp,selectedSubModel:product});
    if(!next||next.physicalRejection)throw Error(JSON.stringify(next?.physicalRejection)||'no transfer');
    raw=next;model=product;cache.clear();placements++;
  }
  const t=performance.now(),hit=cache.has(level);
  if(!hit){
    const v=confirm(raw,{tuning,tuningVariant:'level-delay',p14TargetBasis:'minimum',p14TargetLevel:'L'+level,p14TargetDb:106+3*level,p18TargetBasis:'minimum'});
    if(!v)throw Error('No result');
    cache.set(level,[v.p14AchievedDb,v.achievedP18Hz,v.achievedP19VariationDb,v.achievedP20VariationDb].map(x=>x?.toFixed(4)));
  }
  postMessage({product,level,hit,placements,transfer:Math.round(t-start),solve:Math.round(performance.now()-t),result:cache.get(level)});
 }catch(e){postMessage({fail:e.message})}
};
postMessage({ready:true,name:self.name});
