import React from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ExportButton({ label, busyKey, busy, onClick, disabled, title }) {
  const working = busy === busyKey;
  return (
    <Button type="button" variant="outline" size="sm" disabled={disabled || Boolean(busy)} onClick={onClick} title={title}>
      {working ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
      {label}
    </Button>
  );
}

export function ExportMessage({ message }) {
  if (!message) return null;
  return <p className={`text-xs ${message.ok ? "text-emerald-800" : "text-red-700"}`}>{message.text}</p>;
}

export default function ExportBar({ exports, product, hasDatasets }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <ExportButton label="Export Product — JSON" busyKey="json" busy={exports.busy} onClick={() => exports.exportJson(product)} />
        <ExportButton label="Export Product — ZIP engineering package" busyKey="zip" busy={exports.busy} onClick={() => exports.exportPackage(product)} />
        <ExportButton
          label="Export Available Datasets — CSV and original formats"
          busyKey="datasets"
          busy={exports.busy}
          disabled={!hasDatasets}
          title={hasDatasets ? undefined : "Sound Proof holds no datasets for this product."}
          onClick={() => exports.exportDatasets(product)}
        />
      </div>
      <ExportMessage message={exports.message} />
    </div>
  );
}