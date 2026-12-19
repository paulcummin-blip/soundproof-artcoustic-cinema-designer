import React, { useState } from "react";
import StatusPill from "./StatusPill";
import DatasetChart from "./DatasetChart";
import { EVIDENCE_CLASSES } from "../model/vocabulary";

function DatasetCard({ dataset }) {
  const [open, setOpen] = useState(false);
  const available = dataset.availability === "available";
  const evidence = EVIDENCE_CLASSES[dataset.evidence];
  return (
    <div className={`rounded-md border p-4 ${available ? "border-[#DCDBD6] bg-white" : "border-dashed border-[#DCDBD6] bg-[#FBFAF8]"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-bold text-[#1B1A1A]">{dataset.label}</h4>
        <StatusPill tone={available ? "green" : "gray"}>{available ? "Available" : "Not held"}</StatusPill>
        <StatusPill tone={evidence.tone} title={evidence.meaning}>{evidence.label}</StatusPill>
      </div>
      {available ? (
        <>
          <dl className="mt-2 space-y-1 text-xs text-[#3E4349]">
            {dataset.details.map((d) => (
              <div key={d.k} className="grid gap-x-3 md:grid-cols-[9rem_minmax(0,1fr)]"><dt className="font-semibold">{d.k}</dt><dd>{d.v}</dd></div>
            ))}
          </dl>
          <button type="button" onClick={() => setOpen((o) => !o)} className="mt-3 text-xs font-semibold text-[#213428] underline underline-offset-2">
            {open ? "Hide graph" : "Show graph"}
          </button>
          {open ? <div className="mt-2"><DatasetChart chart={dataset.chart()} /></div> : null}
        </>
      ) : (
        <p className="mt-2 text-xs text-[#3E4349]">{dataset.reason}</p>
      )}
    </div>
  );
}

export default function DatasetsSection({ datasets }) {
  const available = datasets.filter((d) => d.availability === "available");
  const missing = datasets.filter((d) => d.availability !== "available");
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wide text-[#625143]">Datasets held ({available.length})</h3>
        {available.length ? available.map((d) => <DatasetCard key={d.id} dataset={d} />)
          : <p className="rounded-md border border-dashed border-[#DCDBD6] bg-[#FBFAF8] p-4 text-sm text-[#3E4349]">Sound Proof holds no measured or engineering datasets for this product. Only the scalar specifications are available.</p>}
      </section>
      <section className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wide text-[#625143]">Not held ({missing.length})</h3>
        {missing.map((d) => <DatasetCard key={d.id} dataset={d} />)}
      </section>
    </div>
  );
}