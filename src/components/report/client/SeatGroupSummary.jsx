import InlineSeatGrades from './InlineSeatGrades';
import React from 'react';

export default function SeatGroupSummary({groups, fallback}) {
  if (!groups?.length) return fallback ? <div style={{textAlign:'center'}}>Lowest assessed seat result — {fallback}</div> : null;
  return <div style={{display:'flex',flexWrap:'wrap',justifyContent:'center',gap:'4px 24px',color:'#21372c',borderTop:'1px solid #d6ded8',marginTop:10,paddingTop:7,fontSize:15,flexShrink:0,breakInside:'avoid'}}>
    {groups.map(({label,result}) => <span key={label}><strong>{label}</strong> — <InlineSeatGrades text={result} /></span>)}
  </div>;
}
