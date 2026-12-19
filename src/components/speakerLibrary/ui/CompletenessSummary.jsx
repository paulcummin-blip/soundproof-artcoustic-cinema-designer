import React from "react";
import StatusPill from "./StatusPill";
import { EVIDENCE_CLASSES, FIELD_STATUS } from "../model/vocabulary";

function Stat({ label, value, tone }) {
  const colour = { red: "text-red-700", amber: "text-amber-700", green: "text-emerald-800", gray: "text-neutral-500", blue: "text-sky-700" }[tone] || "text-[#1B1A1A]";
  return (
    <div className="rounded-md border border-[#DCDBD6] bg-white px-4 py-3">
      <div className={`text-2xl font-bold ${colour}`}>{value}</div>
      <div className="text-xs text-[#3E4349]">{label}</div>
    </div>
  );
}

export default function CompletenessSummary({ completeness }) {
  const c = completeness;
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Parameters with data" value={`${c.available} of ${c.fields}`} tone="green" />
        <Stat label="Missing" value={c.missing} tone="gray" />
        <Stat label="Conflicting" value={c.conflicting} tone={c.conflicting ? "red" : "gray"} />
        <Stat label="Role-specific differences" value={c.role_specific} tone="blue" />
        <Stat label="Unverified provenance" value={c.unverified} tone={c.unverified ? "amber" : "gray"} />
        <Stat label="Datasets held (measured)" value={`${c.datasets_available} (${c.datasets_measured})`} tone="green" />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#3E4349]">
        <span className="font-semibold">Key:</span>
        {Object.values(FIELD_STATUS).map((s) => <StatusPill key={s.label} tone={s.tone}>{s.label}</StatusPill>)}
        {["measured", "manufacturer", "application_stored", "engineering_curve", "derived", "unavailable"].map((k) => (
          <StatusPill key={k} tone={EVIDENCE_CLASSES[k].tone} title={EVIDENCE_CLASSES[k].meaning}>{EVIDENCE_CLASSES[k].label}</StatusPill>
        ))}
      </div>
      <p className="text-xs text-[#625143]">Missing information is not an error. Sound Proof states what it holds and never generates measurement data.</p>
    </section>
  );
}