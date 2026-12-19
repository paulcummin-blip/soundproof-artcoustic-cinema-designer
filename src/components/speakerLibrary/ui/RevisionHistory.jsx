import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import StatusPill from "./StatusPill";
import ChangeList from "./ChangeList";
import { callLibrary, formatStamp, readRevisions } from "./libraryActions";

function RestorePanel({ revision, identity, onDone }) {
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const args = { ...identity, revision_id: revision.id, reason };
  const run = async (work) => {
    setBusy(true); setError(null);
    try { await work(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const needsConfirm = preview?.changes?.some((c) => c.sensitive);
  return (
    <div className="mt-2 space-y-2 rounded-md border border-[#DCDBD6] bg-[#FBFAF8] p-3">
      <Input value={reason} onChange={(e) => { setReason(e.target.value); setPreview(null); }} placeholder="Reason for restoring this revision" />
      {preview ? <ChangeList changes={preview.changes} /> : null}
      {needsConfirm ? (
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />I confirm the engineering-sensitive changes above.</label>
      ) : null}
      {error ? <p className="text-sm text-red-800">{error}</p> : null}
      {!preview ? (
        <Button size="sm" variant="outline" disabled={busy || !reason.trim()} onClick={() => run(async () => setPreview(await callLibrary("previewRestore", args)))}>Preview restore</Button>
      ) : (
        <Button size="sm" disabled={busy || (needsConfirm && !confirm) || !preview.can_publish && !needsConfirm} onClick={() => run(async () => { await callLibrary("restore", { ...args, confirm_sensitive: confirm }); await onDone(); })}>
          Restore revision {revision.library.revision_number}
        </Button>
      )}
    </div>
  );
}

// LIBRARY-03A — every published revision, newest first. A restore publishes the earlier
// values as a new revision; nothing in the history is ever rewritten.
export default function RevisionHistory({ record, onChanged }) {
  const { product, database } = record;
  const { published, publishing } = readRevisions(database.allSpecs);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState(null);
  const identity = { product_key: product.key, product_name: product.name, existing_product_id: database.product?.id };

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-bold uppercase tracking-wide text-[#625143]">Revision history</h3>
      {publishing.length ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          A publication was interrupted.
          <Button size="sm" variant="outline" onClick={async () => { try { await callLibrary("recover", identity); await onChanged(); } catch (e) { setError(e.message); } }}>Complete it</Button>
        </div>
      ) : null}
      {error ? <p className="text-sm text-red-800">{error}</p> : null}
      {!published.length ? <p className="text-sm text-neutral-500">No library revisions have been published for this product yet.</p> : (
        <ul className="divide-y divide-[#ECEAE5] rounded-md border border-[#DCDBD6] bg-white">
          {published.map((rev) => {
            const isCurrent = rev.id === database.product?.current_specification_id;
            return (
              <li key={rev.id} className="px-3 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#1B1A1A]">Revision {rev.library.revision_number}</span>
                  {isCurrent ? <StatusPill tone="green">Current</StatusPill> : <StatusPill tone="gray">Superseded</StatusPill>}
                  {rev.library.verification_status === "manufacturer_verified" ? <StatusPill tone="blue">Manufacturer verified</StatusPill> : null}
                  <span className="text-xs text-[#3E4349]">{formatStamp(rev.library.published_at)} · {rev.library.published_by}</span>
                  {!isCurrent ? <Button size="sm" variant="ghost" onClick={() => setOpen(open === rev.id ? null : rev.id)}>Restore</Button> : null}
                </div>
                <p className="mt-1 text-xs text-[#3E4349]">{rev.library.revision_reason || "No reason recorded."} · {(rev.library.change_log || []).length} field change(s)</p>
                {open === rev.id ? <RestorePanel revision={rev} identity={identity} onDone={async () => { setOpen(null); await onChanged(); }} /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}