import React from 'react';
export default function SharedPilotPlan({ design }) {
  if (!design) return <p>Saved drawing unavailable.</p>;
  const {room,seats,speakers,screen} = design;
  const scale = 300 / Math.max(room.width,room.length);
  const w = room.width*scale, l = room.length*scale;
  return <figure style={{maxWidth:480}}>
    <svg role="img" aria-label="Read-only cinema plan" viewBox={`0 0 ${w+24} ${l+24}`} width="100%">
      <g transform="translate(12 12)">
        <rect width={w} height={l} fill="#f3f1ed" stroke="#273243"/>
        {screen && <line x1={(room.width-screen.width)*scale/2} x2={(room.width+screen.width)*scale/2}
          y1={(screen.depth ?? 0)*scale} y2={(screen.depth ?? 0)*scale} stroke="#273243" strokeWidth="4"/>}
        {seats.map(({x,y},i)=><rect key={i} x={x*scale-4} y={y*scale-4} width="8" height="8" fill="#28737b"/>)}
        {speakers.map(({x,y},i)=><circle key={i} cx={x*scale} cy={y*scale} r="4" fill="#a55340"/>)}
      </g>
    </svg>
    <figcaption>{room.width} × {room.length} × {room.height} m · Seats ■ · Speakers ●
      {screen?.depth === null && ' · Screen shown at front wall because depth was not saved'}
    </figcaption>
  </figure>;
}
