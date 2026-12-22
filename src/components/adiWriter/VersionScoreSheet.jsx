import React from "react";

/**
 * VersionScoreSheet
 * -----------------
 * One version's nine criteria, its comment, and the stated disqualification that
 * replaces a score when the engineering did not hold. It knows only a version
 * number: nothing here can reveal which writer produced the draft.
 */
export default function VersionScoreSheet({ code, sheet, criteria, onChange, disabled }) {
  const current = sheet || { scores: {}, notes: "", disqualified: false, disqualification_reason: "" };

  return (
    <div className="mt-5 border-t border-[#ECEAE5] pt-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {criteria.map((criterion) => (
          <label key={criterion.key} className="block">
            <span className="block text-[11px] leading-tight text-[#625143]">{criterion.label}</span>
            <input
              type="number"
              min={1}
              max={10}
              inputMode="numeric"
              disabled={disabled || current.disqualified}
              value={current.scores?.[criterion.key] ?? ""}
              onChange={(event) =>
                onChange({
                  scores: {
                    ...(current.scores || {}),
                    [criterion.key]: event.target.value === "" ? null : Number(event.target.value),
                  },
                })
              }
              className="mt-1 min-h-[38px] w-full rounded-md border border-[#DCDBD6] px-2 text-sm text-[#213428] disabled:bg-[#F6F3EE] disabled:opacity-60"
            />
          </label>
        ))}
      </div>

      <label className="mt-4 block">
        <span className="block text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">Comments</span>
        <textarea
          rows={3}
          disabled={disabled}
          value={current.notes || ""}
          onChange={(event) => onChange({ notes: event.target.value })}
          placeholder={`What ${code} does well, and what it gets wrong`}
          className="mt-1 w-full rounded-md border border-[#DCDBD6] px-3 py-2 text-sm leading-relaxed text-[#3E4349]"
        />
      </label>

      <label className="mt-3 flex items-center gap-2 text-sm text-[#3E4349]">
        <input
          type="checkbox"
          disabled={disabled}
          checked={current.disqualified === true}
          onChange={(event) => onChange({ disqualified: event.target.checked })}
          className="h-4 w-4"
        />
        Disqualify this version: the engineering or factual evidence did not hold
      </label>

      {current.disqualified && (
        <input
          type="text"
          disabled={disabled}
          value={current.disqualification_reason || ""}
          onChange={(event) => onChange({ disqualification_reason: event.target.value })}
          placeholder="State the reason"
          className="mt-2 min-h-[38px] w-full rounded-md border border-[#DCDBD6] px-3 text-sm text-[#3E4349]"
        />
      )}
    </div>
  );
}