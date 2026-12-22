import React from "react";
import { Button } from "@/components/ui/button";
import VersionScoreSheet from "@/components/adiWriter/VersionScoreSheet";

/**
 * VersionDraftCard
 * ----------------
 * One anonymous version: its six commercial sections, whether the engineering held,
 * and the reviewer's sheet for it. It states a version number and nothing that could
 * identify the writer.
 */
const STATE_LABEL = {
  in_progress: "In progress",
  not_produced: "Not produced",
  not_generated: "Not written yet",
};

export default function VersionDraftCard({
  version,
  duplicateOf,
  sheet,
  criteria,
  onChange,
  onFavourite,
  isFavourite,
  onRetry,
  canRetry,
  disabled,
}) {
  const stateLabel = STATE_LABEL[version.unavailable_reason] || null;
  const unavailable = version.state === "pending" ? "This version has not run yet."
    : version.state === "running" ? "This version is being written."
    : version.engineering?.violation_count > 0 ? "The draft failed the writing or evidence checks. No approved text was saved."
    : "No usable draft was saved for this version.";
  const canRetryNow = !version.available && version.state === "failed" && canRetry;

  return (
    <article className="rounded-lg border border-[#DCDBD6] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-bold" style={{ color: "#213428", fontFamily: "Didact Gothic, sans-serif" }}>
            {version.code}
          </h2>
          {version.available && (
            <span
              className="rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]"
              style={
                version.engineering?.valid
                  ? { background: "#EDF3EF", color: "#213428" }
                  : { background: "#FBEDEA", color: "#A33A2B" }
              }
            >
              {version.engineering?.valid ? "Checks passed" : "Flagged · internal review only"}
            </span>
          )}
          {!version.available && stateLabel && (
            <span className="rounded bg-[#F6F3EE] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#625143]">
              {stateLabel}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {canRetryNow && (
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRetry} className="min-h-[36px]">
              Run this version again
            </Button>
          )}
          {version.available && (
            <Button
              type="button"
              variant={isFavourite ? "default" : "outline"}
              size="sm"
              disabled={disabled}
              onClick={onFavourite}
              className={`min-h-[36px] ${isFavourite ? "bg-[#213428] text-white hover:bg-[#2A4434]" : ""}`}
            >
              {isFavourite ? "Preferred" : "Mark as preferred"}
            </Button>
          )}
        </div>
      </div>

      {version.available ? (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-[#625143]">
            {version.sections.filter(section => section.present).length} of {version.sections.length} sections written.
            {duplicateOf && <strong> Identical wording to {duplicateOf}.</strong>}
          </p>
          {!!version.engineering?.flags?.length && <p className="text-sm text-[#8C4126]">
            Checks to review · {version.engineering.flags.map(flag => flag.replaceAll('_', ' ')).join(', ')}
          </p>}
          {version.sections.map((section) => (
            <div key={section.section}>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8B8378]">{section.label}</h3>
              <p className="mt-1 text-sm leading-relaxed text-[#3E4349]">
                {section.present ? section.text : <span className="italic text-[#8B8378]">This section was left out of this version.</span>}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm italic text-[#8B8378]">
          {unavailable}
        </p>
      )}

      {version.available && (
        <VersionScoreSheet code={version.code} sheet={sheet} criteria={criteria} onChange={onChange} disabled={disabled} />
      )}
    </article>
  );
}