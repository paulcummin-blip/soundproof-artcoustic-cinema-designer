// PrimaryLedEngineeringPanel.jsx
// Engineering Mode view of the commissioned (Primary-led) recommendation. It is
// read-only: it applies nothing and changes no design, grade or Room response.
// Renders nothing outside Engineering Mode.

import React from "react";
import { useEngineeringMode } from "@/components/state/useEngineeringMode";
import { usePrimaryLed, PRIMARY_LED_STATUS as STATUS } from "./primaryLedStore";
import { OUTCOME } from "./primaryLedConstants";

const pct = (n) => `${Math.round(n * 1000) / 10}%`;
const db = (n) => (Number.isFinite(n) ? `${n > 0 ? "+" : ""}${n.toFixed(2)} dB` : "n/a");

const OUTCOME_COPY = {
  [OUTCOME.PASSING]: "Every occupied seat is within the Artcoustic ±5 dB screen",
  [OUTCOME.LIMITED]: "Best assessed layout; one or more occupied seats are outside the screen",
  [OUTCOME.UNAVAILABLE]: "No assessable layout",
  [OUTCOME.INCOMPLETE]: "Evidence incomplete; no verdict",
};

const STATUS_COPY = {
  [STATUS.IDLE]: "Not started.",
  [STATUS.WAITING]: "Waiting for the design to settle.",
  [STATUS.RUNNING]: "Commissioning the feasible layouts…",
  [STATUS.ERROR]: "The evaluation could not complete.",
};

const REASON_COPY = {
  "stage1-refinements-pending": "Stage 1 refinements for this design are not complete yet.",
  "stage1-refinements-not-retained": "Stage 1 refinements are not retained for a restored design; this is produced when Stage 1 next recalculates.",
  "design-changed": "The design changed; recommendation pending.",
  restarting: "Restarting after a design change.",
  "no-primary-seat": "At least one occupied Primary seat is required.",
  "mixed-subwoofer-models": "Installed subwoofers are not one model.",
};

function wallText(arrangement) {
  const wall = (rear) => arrangement.filter((s) => (s.yNorm >= 0.5) === rear).map((s) => pct(s.xNorm)).sort((a, b) => parseFloat(a) - parseFloat(b)).join(" / ");
  return [`Front ${wall(false) || "none"}`, `Rear ${wall(true) || "none"}`].join("  ·  ");
}

export default function PrimaryLedEngineeringPanel({ recKey }) {
  const { engineeringMode } = useEngineeringMode();
  const state = usePrimaryLed(recKey);
  if (!engineeringMode) return null;
  const result = state.status === STATUS.COMPLETE ? state.result : null;
  const progress = state.progress?.total ? ` (${state.progress.done}/${state.progress.total})` : "";

  return (
    <section className="mt-3 rounded-md border border-[#DCDBD6] bg-white p-3 text-xs text-[#3E4349]" data-testid="primary-led-panel">
      <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#625143]">
        Commissioned recommendation · Engineering validation
      </div>
      {!result && (
        <div className="mt-1.5">
          {STATUS_COPY[state.status] || "Unavailable."}{state.status === STATUS.RUNNING ? progress : ""}
          {state.reason && state.status !== STATUS.RUNNING ? <span className="text-[#8B8378]"> {REASON_COPY[state.reason] || `(${state.reason})`}</span> : null}
        </div>
      )}
      {result && (
        <div className="mt-1.5 space-y-1.5">
          <div className="font-semibold text-[#213428]">{OUTCOME_COPY[result.outcome] || result.outcome}</div>
          {result.selected && (
            <>
              <div>{wallText(result.selected.arrangement)} · recipe {result.selected.recipeName}</div>
              <div className="text-[#625143]">
                Searched the completed Stage 1 refinement set: {result.admitted} feasible layouts, {result.counts?.rows ?? 0} commissioned rows.
                The ±5 dB all-seat screen is an Artcoustic provisional comparison, not an RP22 criterion; formal P20 is shown as the engine reports it.
              </div>
              <table className="w-full border-collapse">
                <thead><tr className="text-left text-[#625143]"><th>Seat</th><th>Group</th><th>Worst error</th><th>At</th><th>Screen</th><th>P20</th></tr></thead>
                <tbody>
                  {result.selected.assessment.seats.map((seat) => (
                    <tr key={seat.seatId} className={seat.outside ? "text-red-700" : ""}>
                      <td>{seat.seatId}</td><td>{seat.group}</td><td>{db(seat.thirdDb)}</td>
                      <td>{Math.round(seat.thirdHz * 10) / 10} Hz</td>
                      <td>{seat.outside ? "Outside" : "Pass"}</td>
                      <td>±{seat.formalP20Db.toFixed(2)} dB{seat.formalP20Level != null ? ` · L${seat.formalP20Level}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {result.reason && <div className="text-[#8B8378]">({result.reason})</div>}
        </div>
      )}
    </section>
  );
}