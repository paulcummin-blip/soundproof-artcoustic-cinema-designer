import React from "react";
import StatusPill from "./StatusPill";
import { formatValue } from "./formatValue";

const PATHWAY_STATUS = {
  effective: { label: "Used by calculations", tone: "green" },
  not_consumed: { label: "Not used by any calculation", tone: "amber" },
  no_record: { label: "No record", tone: "gray" },
};

function PathwayCard({ pathway }) {
  const status = PATHWAY_STATUS[pathway.status] || PATHWAY_STATUS.no_record;
  return (
    <div className="rounded-md border border-[#DCDBD6] bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-bold text-[#1B1A1A]">{pathway.label}</h4>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
      </div>
      <p className="mt-1 text-xs text-[#3E4349]">{pathway.summary}</p>
      <p className="mt-1 text-xs text-neutral-500">Source: <code>{pathway.source.module}</code>. {pathway.source.usedBy}</p>
      {pathway.entries.map((entry) => (
        <div key={entry.scope} className="mt-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#625143]">{entry.scope}</div>
          <dl className="mt-1 grid gap-x-4 gap-y-1 text-sm md:grid-cols-2">
            {entry.values.map((v) => (
              <div key={v.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F0EEE9] py-1">
                <dt className="text-[#3E4349]">{v.label}</dt>
                <dd className="font-semibold text-[#1B1A1A]">
                  {formatValue(v.value)}{v.unit && v.value !== null && typeof v.value !== "string" ? ` ${v.unit}` : ""}
                  {v.note ? <div className="text-xs font-normal italic text-neutral-500">{v.note}</div> : null}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      {pathway.lookups ? (
        <div className="mt-3 text-xs text-[#3E4349]">
          <div className="font-semibold">Table lookup results</div>
          <ul className="mt-1 space-y-0.5">
            {pathway.lookups.map((l) => (
              <li key={l.input}><code>{l.input}</code>: {l.matched ? "finds an entry" : "finds no entry"}</li>
            ))}
          </ul>
          <div className="mt-1 italic text-neutral-500">{pathway.lookupNote}</div>
        </div>
      ) : null}
    </div>
  );
}

export default function EngineeringValuesSection({ engineering }) {
  const anyDiffers = engineering.comparison.some((r) => r.differs);
  return (
    <div className="space-y-5">
      <section className="rounded-md border border-[#DCDBD6] bg-[#FBFAF8] p-4">
        <h3 className="text-sm font-bold text-[#1B1A1A]">Calculation authority</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#3E4349]">
          {engineering.authority.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wide text-[#625143]">Registry and speaker-table pathways compared</h3>
          <StatusPill tone={anyDiffers ? "red" : "green"}>{anyDiffers ? "Pathways differ" : "Pathways agree"}</StatusPill>
        </div>
        <div className="overflow-x-auto rounded-md border border-[#DCDBD6] bg-white">
          <table className="w-full text-sm">
            <thead className="bg-[#F6F3EE] text-left text-xs uppercase text-[#625143]">
              <tr><th className="px-4 py-2">Parameter</th><th className="px-4 py-2">Registry pathway</th><th className="px-4 py-2">Speaker-table pathway</th><th className="px-4 py-2" /></tr>
            </thead>
            <tbody>
              {engineering.comparison.map((row) => (
                <tr key={row.id} className={`border-t border-[#ECEAE5] ${row.differs ? "bg-red-50/40" : ""}`}>
                  <td className="px-4 py-2">{row.label}</td>
                  <td className="px-4 py-2 font-semibold">{formatValue(row.values.registry_spl_meta)} {row.values.registry_spl_meta !== null ? row.unit : ""}</td>
                  <td className="px-4 py-2 font-semibold">{row.values.central_spl_table === null ? "No entry" : `${formatValue(row.values.central_spl_table)} ${row.unit}`}</td>
                  <td className="px-4 py-2">{row.differs ? <StatusPill tone="red">Differs</StatusPill> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wide text-[#625143]">Pathways</h3>
        {engineering.pathways.map((p) => <PathwayCard key={p.id} pathway={p} />)}
      </section>
    </div>
  );
}