import React, { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import StatusPill from "./StatusPill";
import { callLibrary, formatStamp } from "./libraryActions";

const KINDS = [
  ["frequency_response", "Frequency response"], ["polar_horizontal", "Horizontal polar"], ["polar_vertical", "Vertical polar"],
  ["spherical_directivity", "Spherical directivity"], ["phase_impulse", "Phase / impulse"], ["impedance", "Impedance"],
  ["max_spl_vs_frequency", "Maximum SPL vs frequency"], ["driver_parameters", "Driver parameters"], ["thermal_excursion", "Thermal / excursion"],
  ["manufacturer_engineering_file", "Manufacturer engineering file"], ["supporting_document", "Supporting document"],
];
const FIELDS = [
  ["measurement_conditions", "Measurement conditions"], ["units", "Units"], ["reference_axes", "Reference axes"],
  ["data_source", "Data source"], ["dataset_revision", "Dataset revision"],
];

async function sha256Hex(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function DatasetRow({ doc, onChanged }) {
  const d = doc.dataset || {};
  const [error, setError] = useState(null);
  const open = async () => {
    try { const r = await callLibrary("datasetFileUrl", { document_id: doc.id }); window.open(r.signed_url, "_blank", "noopener"); } catch (e) { setError(e.message); }
  };
  const withdraw = async () => {
    const reason = window.prompt("Reason for withdrawing this file:");
    if (!reason) return;
    try { await callLibrary("withdrawDataset", { document_id: doc.id, reason }); await onChanged(); } catch (e) { setError(e.message); }
  };
  return (
    <li className="px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[#1B1A1A]">{doc.title || d.file_name}</span>
        <StatusPill tone={d.status === "withdrawn" ? "red" : "green"}>{d.status === "withdrawn" ? "Withdrawn" : "Active"}</StatusPill>
        <StatusPill tone="gray" title="Held and exportable only. Never a calculation input.">Not an engineering input</StatusPill>
        <span className="text-xs text-[#3E4349]">{formatStamp(d.uploaded_at)} · {d.uploaded_by}</span>
      </div>
      <p className="mt-1 break-all text-xs text-[#3E4349]">{d.kind} · {d.file_name} · {Math.round((d.file_size || 0) / 1024)} KB · SHA-256 {String(d.sha256 || "").slice(0, 16)}…</p>
      {d.status === "withdrawn" ? <p className="text-xs text-red-800">Withdrawn: {d.withdrawn_reason}</p> : null}
      {error ? <p className="text-xs text-red-800">{error}</p> : null}
      <div className="mt-1 flex gap-2">
        <Button size="sm" variant="ghost" onClick={open}>Download</Button>
        {d.status !== "withdrawn" ? <Button size="sm" variant="ghost" onClick={withdraw}>Withdraw</Button> : null}
      </div>
    </li>
  );
}

// LIBRARY-03A — upload a supporting acoustic file. It is stored privately, byte for byte,
// and checked back against its SHA-256 on the server. It is retained and exportable only.
export default function DatasetUpload({ record, onChanged }) {
  const { product, database } = record;
  const docs = (database.documents || []).filter((d) => d.dataset);
  const fileRef = useRef(null);
  const [kind, setKind] = useState(KINDS[0][0]);
  const [meta, setMeta] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Choose a file first.");
    setBusy(true); setError(null);
    try {
      const sha256 = await sha256Hex(file);
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await callLibrary("registerDataset", {
        product_key: product.key, product_name: product.name, existing_product_id: database.product?.id, dataset_kind: kind, file_uri, sha256,
        file_name: file.name, content_type: file.type, ...meta,
      });
      fileRef.current.value = "";
      setMeta({});
      await onChanged();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-bold uppercase tracking-wide text-[#625143]">Uploaded acoustic files</h3>
      {docs.length ? <ul className="divide-y divide-[#ECEAE5] rounded-md border border-[#DCDBD6] bg-white">{docs.map((d) => <DatasetRow key={d.id} doc={d} onChanged={onChanged} />)}</ul>
        : <p className="text-sm text-neutral-500">No files have been uploaded for this product.</p>}
      <div className="space-y-2 rounded-md border border-[#DCDBD6] bg-[#FBFAF8] p-4">
        <div className="grid gap-2 md:grid-cols-2">
          <input ref={fileRef} type="file" className="text-sm" />
          <select className="h-9 rounded-md border border-[#DCDBD6] bg-white px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          {FIELDS.map(([k, label]) => <Input key={k} placeholder={label} value={meta[k] || ""} onChange={(e) => setMeta((m) => ({ ...m, [k]: e.target.value }))} />)}
        </div>
        {error ? <p className="text-sm text-red-800">{error}</p> : null}
        <Button onClick={upload} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Upload file (stored privately)</Button>
      </div>
    </section>
  );
}