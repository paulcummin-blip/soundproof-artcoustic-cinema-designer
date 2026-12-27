import React from 'react';

export default function PreliminarySources({sources, toPx, scale, zoom}) {
  const radius = Math.max(6 / zoom, Math.min(11 / zoom, scale * 0.11));
  return <g pointerEvents="none" aria-hidden="true" className="text-muted-foreground">
    {sources.map(({id,x,y}) => {
      const [cx,cy] = toPx(x,y);
      return <g key={id} transform={`translate(${cx} ${cy})`}>
        <circle r={radius} className="fill-background/90" stroke="currentColor" strokeWidth={1.5/zoom} strokeDasharray={`${3/zoom} ${2/zoom}`} />
        <circle r={radius*0.34} fill="currentColor" />
      </g>;
    })}
  </g>;
}