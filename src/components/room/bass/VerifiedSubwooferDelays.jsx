import React from 'react';
import {verifiedSubwooferDelays} from './verifiedSubwooferDelays';

export default function VerifiedSubwooferDelays({authority,fingerprint,instances,roomDims,showPending=false,print=false}){
  const rows=verifiedSubwooferDelays({authority,fingerprint,instances,roomDims});
  if(!rows)return showPending?<p className="text-xs text-muted-foreground">Individual delays will be available when the current bass calculation includes verified alignment settings.</p>:null;
  return <section className={'rounded-lg border bg-white p-3 space-y-2'+(print?' report-page-block':'')} data-report-block="verified-subwoofer-delays"
    style={print?{breakInside:'avoid',pageBreakInside:'avoid',fontSize:'9pt',margin:'4mm 0',color:'#213428'}:undefined}>
    <h4 className="font-semibold">Subwoofer delay alignment</h4>
    <table className="w-full text-sm tabular-nums" style={print?{fontSize:'8pt',borderCollapse:'collapse'}:undefined}>
      <thead><tr className="border-b text-left"><th className="py-1">Subwoofer</th><th className="py-1">Location</th><th className="py-1 text-right">Delay (ms)</th><th className="py-1 text-right">Equivalent (cm)</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.id} className="border-b" data-subwoofer-id={r.id}><td className="py-1.5">{r.label}</td><td>{r.location}</td><td className="text-right">{r.ms.toFixed(2)}</td><td className="text-right">{r.cm.toFixed(1)}</td></tr>)}</tbody>
    </table>
    <p className="text-xs text-muted-foreground" style={print?{fontSize:'7.5pt'}:undefined}>Individual time alignment is crucial to achieving these results. Choose an AV amplifier or DSP processor that supports independent delay for every subwoofer. The equivalent distance is the extra sound travel represented by the delay, not the measured speaker distance. Verify the alignment during commissioning.</p>
  </section>;
}
