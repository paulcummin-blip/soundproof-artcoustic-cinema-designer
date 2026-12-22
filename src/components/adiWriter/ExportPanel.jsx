import React, { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * ExportPanel
 * -----------
 * The anonymous document, for an independent editorial opinion before the reveal.
 * It is built by the server from the round's stored drafts with no answer key, and
 * nothing here can add one.
 */
export default function ExportPanel({ exported, onExport, busy, disabled }) {
  const [copied, setCopied] = useState(false);

  const download = () => {
    if (!exported?.text) return;
    const blob = new Blob([exported.text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exported.filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const copy = async () => {
    if (!exported?.text) return;
    try {
      await navigator.clipboard.writeText(exported.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="rounded-lg border border-[#DCDBD6] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-[#625143]">Anonymous export</h2>
          <p className="mt-1 text-sm text-[#3E4349]">
            The cinema, the customer&rsquo;s brief and every version, with no writer, provider, model or cost identified.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || busy}
          onClick={onExport}
          className="min-h-[40px]"
        >
          Build anonymous document
        </Button>
      </div>

      {exported?.text && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={download} className="min-h-[36px] bg-[#213428] text-white hover:bg-[#2A4434]">
              Download
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={copy} className="min-h-[36px]">
              {copied ? "Copied" : "Copy text"}
            </Button>
            <span className="text-xs text-[#8B8378]">
              {exported.filename} · {exported.versions} version(s) included
            </span>
          </div>
          <textarea
            readOnly
            rows={16}
            value={exported.text}
            className="mt-3 w-full rounded-md border border-[#DCDBD6] bg-[#FCFBF9] px-3 py-2 font-mono text-xs leading-relaxed text-[#3E4349]"
          />
        </div>
      )}
    </section>
  );
}