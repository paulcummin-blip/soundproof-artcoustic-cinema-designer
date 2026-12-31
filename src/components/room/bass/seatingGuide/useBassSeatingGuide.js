import {useEffect,useMemo,useSyncExternalStore} from 'react';
import {checkSeats,fieldFailed,fieldVersion,getField,getSeatDepth,subscribeFields} from './fieldService';
import {usePlacementGuideModel} from './usePlacementGuidePreparation';
import {guideListeners,listeningHeights,heightFieldKey,heightRegions} from './heightAwareGuide';

// The persistent owner prepares physical fields. Exact listeners use the same
// neutral preparation and their actual XYZ, independently of raster sampling.
export default function useBassSeatingGuide(enabled,state,seats,range,movingSub) {
  const {current,preliminary,quantity,update}=usePlacementGuideModel(state);
  const key=enabled&&!movingSub?current?.key:null;
  const positions=guideListeners(seats,state?.rowEarHeights);
  const heights=listeningHeights(positions,state?.rowEarHeights,state?.roomDims?.heightM);
  const keys=key?heights.map(z=>heightFieldKey(key,z)):[];
  const readVersion=()=>[fieldVersion(key),...keys.map(fieldVersion)].join('|');
  const version=useSyncExternalStore(subscribeFields,readVersion,readVersion);
  const seatKey=JSON.stringify(positions),heightKey=JSON.stringify(heights);
  const rowKey=JSON.stringify((seats||[]).map(s=>s.rowNumber??null));
  useEffect(()=>{if(key&&heights.length)checkSeats(key,JSON.parse(seatKey));},[key,seatKey,heightKey]);
  const band=range==='focus'?'focus':'standard';
  const result=useMemo(()=>{
    const fields=keys.map(getField);
    const unavailable=!key||!heights.length||keys.some(fieldFailed);
    const regions=heightRegions(positions,heights,JSON.parse(rowKey));
    const ready=!unavailable&&regions&&fields.length&&fields.every(f=>f?.[band]);
    const exact=key?positions.map(p=>getSeatDepth(key,p)):[];
    const depths=exact.map(v=>v?.[band]??null);
    const field=ready ? {
      width:fields[0][band].width,length:fields[0][band].length,
      planes:heights.map((z,i)=>({z,field:fields[i][band]})),regions,
      seats:positions.map((p,i)=>({...p,score:depths[i]})),
    }:null;
    return {field,depths,unavailable:unavailable||!regions,
      loading:!unavailable&&!fields.every(f=>f?.complete),
      refining:!!ready&&!fields.every(f=>f?.complete)};
  },[key,seatKey,heightKey,rowKey,band,version]);
  if(!enabled)return null;
  const applied=state.subwooferInstances?.some(i=>i.enabled!==false)&&state.subwooferInstances.filter(i=>i.enabled!==false).every(i=>['discovery','standard-guide'].includes(i.positionSource));
  const selector=preliminary&&!applied?{quantity,onChange:q=>update({quantity:q,discoverySelected:false})}:null;
  const height=heights[0],multipleHeights=heights.length>1;
  if(movingSub)return {selector,loading:true,height,multipleHeights};
  return {...result,selector,height,multipleHeights,sources:preliminary?current?.sources??null:null};
}
