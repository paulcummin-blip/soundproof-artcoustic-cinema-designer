import React, { useMemo, useState } from "react";
import RP22GradingPill from "@/components/ui/RP22GradingPill";
import { suggestScreenSizes } from "./screenRecommendations";

export default function ScreenSizeRecommendations({screen,rows,planeM,room,formatLength,onApply,disabled}) {
  const result=useMemo(()=>suggestScreenSizes({screen,rows,planeM,room}),[screen,rows,planeM,room]);
  const [selected,setSelected]=useState(null);
  if(!result)return null;
  const {current,options,optimal,competitive}=result;
  const choices=options.filter(o=>!o.current);
  const chosen=[current,...choices].find(o=>o.label===selected)||(optimal?current:choices[0]||current);
  const lines=[current,...choices];
  const length=m=>formatLength?formatLength(m):m.toFixed(2)+" m";
  return <section aria-label="ADI Suggested Screen Size" className="rounded-lg border border-[#E5E5E5] bg-[#FAF9F6] p-3 space-y-3">
    <h3 className="text-[11px] font-semibold tracking-wider uppercase text-[#625143]">ADI Suggested Screen Size</h3>
    <div className="overflow-x-auto"><table className="w-full text-xs text-left border-collapse">
      <thead><tr><th className="pb-2 font-medium text-[#6B7280]">Size</th>{current.rows.map(r=><th key={r.rowNumber} className="pb-2 px-1 text-center font-medium text-[#6B7280] whitespace-nowrap">Row {r.rowNumber}</th>)}</tr></thead>
      <tbody>{lines.map(o=><tr key={o.label} className={o===chosen?"bg-[#F1F0EE]":"bg-white"}>
        <td className="border-t border-[#ECEAE4] p-2 whitespace-nowrap">
          <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="adi-screen-size" checked={o===chosen} onChange={()=>setSelected(o.label)} disabled={disabled}/><span className="font-medium">{o.label}</span></label>
          <div className="text-[10px] text-[#6B7280]">{o.current?(optimal?"Current · Recommended":competitive?"Current · Competitive":"Current"):options[0]===o?"Recommended":""}</div>
          {o.label.endsWith(' TV')&&<div className="text-[10px] text-[#6B7280]">{Number(o.widthInches.toFixed(1))}″ viewing width</div>}
          {o.current&&!o.fits&&<div className="text-[10px] text-red-700">Does not fit room</div>}
          {o.fits&&o.clearances.heightCaution&&<div className="text-[10px] text-amber-800">Ceiling clearance {length(o.clearances.heightClearance)}</div>}
          {o.fits&&o.clearances.widthCaution&&<div className="text-[10px] text-amber-800">Width clearance {length(o.clearances.widthClearance)}</div>}
        </td>{o.rows.map(r=><td key={r.rowNumber} className="border-t border-[#ECEAE4] px-1 py-2 text-center whitespace-nowrap"><RP22GradingPill level={r.level||(r.valid?"FAIL":"N/A")}/><div className="text-[11px] mt-0.5 text-[#6B7280]">{r.displayHorizontal==null?"—":r.displayHorizontal+"°"}</div></td>)}
      </tr>)}</tbody>
    </table></div>
    {choices.length>0&&<button type="button" className="w-full rounded-md bg-[#213428] text-white text-sm px-3 py-2 disabled:opacity-50" disabled={disabled||!chosen||chosen.current} onClick={()=>onApply?.(chosen.screen,{preserveSeating:true})}>Apply {chosen?.label} · Keep seating fixed</button>}
    {!choices.length&&<div className="text-xs text-[#6B7280]">{optimal?"Your current screen is the best fit.":"No suitable alternative fits the current room."}</div>}
  </section>;
}
