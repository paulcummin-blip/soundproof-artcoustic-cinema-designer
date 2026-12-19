import React from "react";
import StatusPill from "./StatusPill";

const show = (value, state, unit) => {
  if (state === "unknown") return "Unknown";
  if (state === "not_applicable") return "Not applicable";
  if (value === null || value === undefined) return "Not stated";
  return `${value}${unit ? ` ${unit}` : ""}`;
};

// A field-by-field list of what a publication or restore would change.
export default function ChangeList({ changes }) {
  if (!changes?.length) return <p className="text-sm text-neutral-500">No changes.</p>;
  return (
    <ul className="divide-y divide-[#ECEAE5] rounded-md border border-[#DCDBD6] bg-white">
      {changes.map((c) => (
        <li key={c.field} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2 text-sm">
          <span className="w-56 font-medium text-[#1B1A1A]">{c.label}</span>
          <span className="text-neutral-500 line-through">{show(c.previous_value, c.previous_state, c.unit)}</span>
          <span className="font-semibold text-[#213428]">{show(c.new_value, c.new_state, c.unit)}</span>
          {c.sensitive ? <StatusPill tone="amber" title="Describes performance">Engineering-sensitive</StatusPill> : null}
          {c.source_reference ? <span className="text-xs text-[#3E4349]">Source: {c.source_reference}</span> : null}
        </li>
      ))}
    </ul>
  );
}