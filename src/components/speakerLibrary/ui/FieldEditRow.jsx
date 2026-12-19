import React from "react";
import { Input } from "@/components/ui/input";
import { SPEC_FIELDS } from "../model/specificationFields";

const STATE_LABELS = { value: "Has a value", unknown: "Unknown", not_applicable: "Not applicable" };
const selectClass = "h-9 rounded-md border border-[#DCDBD6] bg-white px-2 text-sm";

export default function FieldEditRow({ prop, entry, onChange }) {
  const def = SPEC_FIELDS[prop];
  const hasValue = entry.state === "value";
  return (
    <div className="grid items-center gap-2 border-b border-[#ECEAE5] px-3 py-2 last:border-b-0 md:grid-cols-[13rem_minmax(0,9rem)_9rem_minmax(0,1fr)]">
      <label className="text-sm font-medium text-[#1B1A1A]">
        {def.label}{def.unit ? <span className="ml-1 text-xs font-normal text-neutral-500">({def.unit})</span> : null}
      </label>
      {!hasValue ? <span className="text-xs italic text-neutral-500">{STATE_LABELS[entry.state]}</span>
        : def.type === "enum" ? (
          <select className={selectClass} value={entry.value} onChange={(e) => onChange({ value: e.target.value })}>
            <option value="">Not stated</option>
            {def.values.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        ) : (
          <Input value={entry.value} inputMode={def.type === "number" ? "decimal" : "text"} onChange={(e) => onChange({ value: e.target.value })} />
        )}
      <select className={selectClass} value={entry.state} onChange={(e) => onChange({ state: e.target.value })} aria-label={`${def.label} state`}>
        {Object.entries(STATE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <Input placeholder="Source reference" value={entry.source} onChange={(e) => onChange({ source: e.target.value })} aria-label={`${def.label} source`} />
    </div>
  );
}