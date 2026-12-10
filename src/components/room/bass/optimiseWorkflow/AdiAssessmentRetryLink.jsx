// AdiAssessmentRetryLink — the one discreet recovery action ADI Stage E leaves
// in the ordinary interface. Rendered only when the automatic optimisation did
// not (or can not) run by itself. Presentation only: the caller supplies the
// existing workflow start.
import React from "react";

export default function AdiAssessmentRetryLink({ label, onClick, disabled = false }) {
  return (
    <div className="flex items-center">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        data-retry-assessment="true"
        className="text-[11.5px] font-semibold text-[#625143] underline underline-offset-2 hover:text-[#1B1A1A] disabled:cursor-not-allowed disabled:opacity-45"
      >
        {label}
      </button>
    </div>
  );
}