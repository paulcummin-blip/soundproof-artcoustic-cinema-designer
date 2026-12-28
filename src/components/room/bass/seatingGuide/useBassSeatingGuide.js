import {useEffect,useRef,useSyncExternalStore} from 'react';
import {listenerPosition} from './guideInputs';
import {checkSeats,fieldFailed,fieldVersion,getField,getSeatDepth,subscribeFields} from './fieldService';
import {usePlacementGuideModel} from './usePlacementGuidePreparation';

// Display and exact listener checks only. The persistent owner prepares maps
// ahead of time. The field depends on placement, not seating or ADI tuning.
export default function useBassSeatingGuide(enabled,state,seats,range,movingSub) {
  const {current,preliminary,quantity,update}=usePlacementGuideModel(state);
  const key=enabled&&!movingSub?current?.key:null;
  const readVersion=()=>fieldVersion(key);
  useSyncExternalStore(subscribeFields,readVersion,readVersion);
  const field=key?getField(key):null;
  const positions=key?(seats||[]).map(listenerPosition):[];
  const seatKey=JSON.stringify(positions);
  useEffect(()=>{if(key)checkSeats(key,JSON.parse(seatKey));},[key,seatKey]);
  const known=useRef({key:null,seats:new Map()});
  if(known.current.key!==key) known.current={key,seats:new Map()};
  if(!enabled)return null;
  const applied=state.subwooferInstances?.some(i=>i.enabled!==false)&&state.subwooferInstances.filter(i=>i.enabled!==false).every(i=>['discovery','standard-guide'].includes(i.positionSource));
  // A legacy committed reference arrangement must use the canonical selection
  // controls in Seating Layout, not a view-only quantity shortcut.
  const selector=preliminary&&!applied?{quantity,onChange:q=>update({quantity:q,discoverySelected:false})}:null;
  if(movingSub)return {selector,loading:true};
  const unavailable=!key||fieldFailed(key);
  const band=range==='focus'?'focus':'standard';
  const exact=positions.map(p=>getSeatDepth(key,p));
  exact.forEach((depth,i)=>{if(depth)known.current.seats.set(seats[i].id,depth);});
  const depths=key?exact.map((depth,i)=>(depth??known.current.seats.get(seats[i].id))?.[band]??null):undefined;
  return {selector,unavailable,field:unavailable?null:field?.[band]??null,
    sources:preliminary?current?.sources??null:null,depths,
    // Coarse passes are useful early feedback, but never claim to be final.
    loading:!unavailable&&!field?.complete,refining:!!field&&!field.complete};
}
