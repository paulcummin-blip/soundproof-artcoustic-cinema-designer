import RP22GradingPill from "@/components/ui/RP22GradingPill";
import React from 'react';

export default function InlineSeatGrades({text}) {
  if (typeof text !== 'string') return text;
  return text.split(/(no lower than Level [1-4]\b)/g).map((part,i) =>
    i % 2 ? <span key={i} style={{whiteSpace:'nowrap'}}>no lower than{' '}
      <RP22GradingPill level={'L'+part.slice(-1)} variant="print" style={{verticalAlign:'middle'}} />
    </span> : part);
}
