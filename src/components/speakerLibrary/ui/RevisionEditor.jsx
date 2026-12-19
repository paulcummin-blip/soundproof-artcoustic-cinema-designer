import React, { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import StatusPill from "./StatusPill";
import ChangeList from "./ChangeList";
import FieldEditRow from "./FieldEditRow";
import { SPEC_FIELDS } from "../model/specificationFields";
import { buildPatch, callLibrary, formFromSpec, readRevisions } from "./libraryActions";

// LIBRARY-03A — edit the specification as a draft, review the field-by-field changes,
// then publish a new revision. Publishing changes the library record only.
export default function RevisionEditor({ record, onChanged }) {
  const { product, database } = record;
  const { draft } = readRevisions(database.allSpecs);
  const baseSpec = draft || database.spec;
  const baseKey = `${draft?.id || "none"}:${draft?.updated_date || ""}:${baseSpec?.id || ""}`;
  const base = useMemo(() => formFromSpec(baseSpec), [baseKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState(base);
  const [reason, setReason] = useState("");
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    setForm(base);
    setReason(draft?.library?.revision_reason || "");
    setSource(draft?.library?.default_source_reference || "");
    setPreview(null);
    setConfirm(false);
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = buildPatch(form, base);
  const dirty = Object.keys(patch.meta).length > 0;
  const identity = { product_key: product.key, product_name: product.name, existing_product_id: database.product?.id };

  const run = async (work) => {
    setBusy(true);
    setNotice(null);
    try { await work(); } catch (e) { setNotice({ tone: "red", text: e.message }); } finally { setBusy(false); }
  };

  const persist = async () => {
    if (!dirty && !draft) throw new Error("There are no changes to save.");
    await callLibrary("saveDraft", { ...identity, ...patch, reason, default_source_reference: source });
    await onChanged();
  };

  const save = () => run(async () => { await persist(); setNotice({ tone: "green", text: "Draft saved. It is not used anywhere until published." }); });
  const review = () => run(async () => {
    await persist();
    const result = await callLibrary("previewPublish", identity);
    setPreview(result);
    setConfirm(false);
  });
  const publish = () => run(async () => {
    await persist();
    const result = await callLibrary("publish", { ...identity, confirm_sensitive: confirm });
    setPreview(null);
    await onChanged();
    setNotice({
      tone: result.verified ? "green" : "amber",
      text: result.verified ? `Revision ${result.revision_number} published and verified.` : `Revision ${result.revision_number} published but not verified: ${result.problems.join(" ")}`,
    });
  });
  const discard = () => run(async () => { await callLibrary("discardDraft", identity); await onChanged(); setNotice({ tone: "green", text: "Draft discarded." }); });

  const needsConfirm = preview?.changes?.some((c) => c.sensitive && c.kind !== "verification");
  const update = (prop) => (change) => { setPreview(null); setForm((f) => ({ ...f, [prop]: { ...f[prop], ...change } })); };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-[#625143]">Edit specification</h3>
        {draft ? <StatusPill tone="amber">Draft open</StatusPill> : <StatusPill tone="gray">No draft</StatusPill>}
      </div>
      <p className="text-xs text-[#3E4349]">
        Changes are held as a draft until published. Publishing creates a new revision of the library record; it never changes a value Sound Proof calculates with.
      </p>

      <div className="overflow-hidden rounded-md border border-[#DCDBD6] bg-white">
        {Object.keys(SPEC_FIELDS).map((prop) => <FieldEditRow key={prop} prop={prop} entry={form[prop]} onChange={update(prop)} />)}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1 text-sm font-medium text-[#1B1A1A]">Default source reference
          <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="For example: Artcoustic datasheet, March 2026" />
        </label>
        <label className="space-y-1 text-sm font-medium text-[#1B1A1A]">Reason for the change
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required to publish" />
        </label>
      </div>

      {notice ? <p className={`rounded-md border px-3 py-2 text-sm ${notice.tone === "red" ? "border-red-200 bg-red-50 text-red-800" : notice.tone === "amber" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{notice.text}</p> : null}

      {preview ? (
        <div className="space-y-3 rounded-md border border-[#DCDBD6] bg-[#FBFAF8] p-4">
          <h4 className="text-sm font-bold text-[#1B1A1A]">Review the changes</h4>
          <ChangeList changes={preview.changes} />
          {preview.errors?.length ? <ul className="list-disc pl-5 text-sm text-red-800">{preview.errors.filter((e) => !e.startsWith("Confirm")).map((e) => <li key={e}>{e}</li>)}</ul> : null}
          {needsConfirm ? (
            <label className="flex items-start gap-2 text-sm text-[#1B1A1A]">
              <input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
              I confirm the engineering-sensitive changes above match the cited source.
            </label>
          ) : null}
          <Button onClick={publish} disabled={busy || (needsConfirm && !confirm)}>Publish revision</Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={save} disabled={busy || (!dirty && !draft)}>Save draft</Button>
        <Button onClick={review} disabled={busy || (!dirty && !draft)}>Review and publish</Button>
        {draft ? <Button variant="ghost" onClick={discard} disabled={busy}>Discard draft</Button> : null}
        {busy ? <Loader2 className="h-4 w-4 animate-spin text-neutral-500" /> : null}
      </div>
    </section>
  );
}