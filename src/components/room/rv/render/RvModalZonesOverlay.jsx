import React, {useMemo} from 'react';
import { paintHeightAwareGuide } from '@/components/room/bass/seatingGuide/heightAwareGuidePaint';

export default function RvModalZonesOverlay({field,toPx}) {
  const url = useMemo(() => {
    if (!field || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const scale = Math.min(100, 900 / Math.max(field.width,field.length));
    canvas.width = Math.max(1,Math.round(field.width*scale));
    canvas.height = Math.max(1,Math.round(field.length*scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    paintHeightAwareGuide(field,ctx,canvas.width,canvas.height);
    return canvas.toDataURL();
  },[field]);
  if (!url) return null;
  const [x,y] = toPx(0,0), [right,bottom] = toPx(field.width,field.length);
  return <image href={url} x={Math.min(x,right)} y={Math.min(y,bottom)}
    width={Math.abs(right-x)} height={Math.abs(bottom-y)} preserveAspectRatio="none"
    pointerEvents="none" aria-hidden="true" />;
}