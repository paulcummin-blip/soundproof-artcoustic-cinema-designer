import React from "react";
import StatusPill from "./StatusPill";
import { formatValue } from "./formatValue";
import { EVIDENCE_CLASSES, FIELD_GROUPS, FIELD_STATUS, SOURCES } from "../model/vocabulary";

function Candidates({ field }) {
  if (!field.candidates.length) {
    return <span className="text-xs text-neutral-500">{field.reason || "No source states this value."}</span>;
  }
  const conflict = field.status === "conflicting";
  return (
    <ul className="space-y-1">
      {field.candidates.map((c, i) => (
        <li key={`${c.source}-${c.variant}-${i}`} className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className={`font-semibold ${conflict ? "text-red-800" : "text-[#1B1A1A]"}`}>
            {formatValue(c.value)}{field.unit && typeof c.value !== "object" ? ` ${field.unit}` : ""}
          </span>
          <span className="text-xs text-[#3E4349]">
            {SOURCES[c.source]?.label}{c.role ? ` · ${c.role}` : ""}{c.variant ? ` (${c.variant})` : ""}
          </span>
          {c.note ? <span className="text-xs italic text-neutral-500">{c.note}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export default function SpecificationsSection({ specifications }) {
  return (
    <div className="space-y-6">
      {FIELD_GROUPS.map((group) => {
        const rows = specifications.filter((f) => f.group === group.id);
        if (!rows.length) return null;
        return (
          <section key={group.id}>
            <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#625143]">{group.label}</h3>
            <div className="overflow-hidden rounded-md border border-[#DCDBD6] bg-white">
              {rows.map((field) => (
                <div
                  key={field.id}
                  className={`grid gap-2 border-b border-[#ECEAE5] px-4 py-3 last:border-b-0 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto] ${field.status === "conflicting" ? "bg-red-50/40" : ""}`}
                >
                  <div className="text-sm font-medium text-[#1B1A1A]">
                    {field.label}{field.unit ? <span className="ml-1 text-xs font-normal text-neutral-500">({field.unit})</span> : null}
                  </div>
                  <Candidates field={field} />
                  <div className="flex flex-col items-start gap-1 md:items-end">
                    <StatusPill tone={FIELD_STATUS[field.status].tone}>{FIELD_STATUS[field.status].label}</StatusPill>
                    <StatusPill tone={EVIDENCE_CLASSES[field.evidence]?.tone} title={EVIDENCE_CLASSES[field.evidence]?.meaning}>
                      {EVIDENCE_CLASSES[field.evidence]?.label}
                    </StatusPill>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}