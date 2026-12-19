import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import StatusPill from "./StatusPill";
import { ExportButton, ExportMessage } from "./ExportBar";
import { categoryLabel } from "../model/catalogue";

const FILTERS = [
  { id: "ALL", label: "All" },
  { id: "LCR", label: "Front stage" },
  { id: "SURROUNDS", label: "Surround" },
  { id: "ARCHITECT", label: "Architect" },
  { id: "SUBWOOFERS", label: "Subwoofers" },
];

export default function LibraryCatalogue({ products, records, onOpen, exports }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("ALL");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => (filter === "ALL" || p.category === filter)
      && (!q || `${p.name} ${p.key} ${p.roles.join(" ")}`.toLowerCase().includes(q)));
  }, [products, query, filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-neutral-400" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products" className="pl-8" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => setFilter(f.id)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${filter === f.id ? "border-[#213428] bg-[#213428] text-white" : "border-[#DCDBD6] bg-white text-[#3E4349]"}`}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="ml-auto">
          <ExportButton label="Export Complete Speaker Library — ZIP" busyKey="library" busy={exports.busy} onClick={exports.exportLibrary} />
        </div>
      </div>
      <ExportMessage message={exports.message} />

      <div className="overflow-hidden rounded-md border border-[#DCDBD6] bg-white">
        {visible.map((p) => {
          const c = records.get(p.key)?.completeness;
          return (
            <button key={p.key} type="button" onClick={() => onOpen(p.key)}
              className="grid w-full gap-2 border-b border-[#ECEAE5] px-4 py-3 text-left last:border-b-0 hover:bg-[#FBFAF8] md:grid-cols-[minmax(0,16rem)_minmax(0,12rem)_1fr]">
              <div>
                <div className="text-sm font-semibold text-[#1B1A1A]">{p.name}</div>
                <div className="text-xs text-neutral-500">{p.key}{p.hidden ? " · hidden from selectors" : ""}</div>
              </div>
              <div className="text-xs text-[#3E4349]">{p.roles.map(categoryLabel).join(" · ") || "Speaker data table only"}</div>
              <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
                {c ? (
                  <>
                    <StatusPill tone="green">{c.available} of {c.fields} parameters</StatusPill>
                    {c.conflicting ? <StatusPill tone="red">{c.conflicting} conflicting</StatusPill> : null}
                    {c.role_specific ? <StatusPill tone="blue">{c.role_specific} role-specific</StatusPill> : null}
                    {c.datasets_measured ? <StatusPill tone="green">Measured polar data</StatusPill>
                      : c.datasets_available ? <StatusPill tone="amber">Engineering curve</StatusPill>
                        : <StatusPill tone="gray">No datasets</StatusPill>}
                  </>
                ) : null}
              </div>
            </button>
          );
        })}
        {!visible.length ? <p className="px-4 py-6 text-sm text-neutral-500">No products match.</p> : null}
      </div>
      <p className="text-xs text-neutral-500">{visible.length} of {products.length} products. Selector variants of one loudspeaker (for example an LCR and a surround entry) are listed once.</p>
    </div>
  );
}