import React from "react";

/**
 * RevealTable
 * -----------
 * The answer key, and what each version actually was. This is the only place a
 * candidate, a provider, a model, a brief, a cost or a timing is ever shown, and it
 * is only reachable through the explicit reveal action.
 */
function formatCost(cost) {
  if (!cost) return "—";
  if (cost.available === false) return "—";
  if (typeof cost === "number") return cost.toFixed(4);
  if (typeof cost?.total_cost === "number") return `${cost.currency || ""} ${cost.total_cost.toFixed(4)}`.trim();
  return "—";
}

function formatMs(value) {
  return typeof value === "number" ? `${(value / 1000).toFixed(1)} s` : "—";
}

export default function RevealTable({ reveal, scoring }) {
  if (!Array.isArray(reveal) || reveal.length === 0) return null;

  const rows = scoring?.rows || [];
  const excluded = scoring?.excluded || [];
  const scoreFor = (code) => rows.find((row) => row.code === code);
  const excludedFor = (code) => excluded.find((row) => row.code === code);

  return (
    <section className="rounded-lg border border-[#DCDBD6] bg-white p-5">
      <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-[#625143]">Revealed</h2>
      <p className="mt-1 text-sm text-[#3E4349]">
        The answer key. Nothing above changes: these are the same drafts, now identified.
      </p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#DCDBD6] text-[10px] uppercase tracking-[0.06em] text-[#8B8378]">
              <th className="py-2 pr-3">Version</th>
              <th className="py-2 pr-3">Candidate</th>
              <th className="py-2 pr-3">Provider</th>
              <th className="py-2 pr-3">Model</th>
              <th className="py-2 pr-3">Brief</th>
              <th className="py-2 pr-3">Editorial</th>
              <th className="py-2 pr-3">Engineering</th>
              <th className="py-2 pr-3">Score</th>
              <th className="py-2 pr-3">Time</th>
              <th className="py-2">Cost</th>
            </tr>
          </thead>
          <tbody>
            {reveal.map((row) => {
              const scored = scoreFor(row.code);
              const disqualified = excludedFor(row.code);
              return (
                <tr key={row.code} className="border-b border-[#F1EFEA] align-top text-[#3E4349]">
                  <td className="py-2 pr-3 font-semibold text-[#213428]">{row.code}</td>
                  <td className="py-2 pr-3">{row.label || row.candidate_id}</td>
                  <td className="py-2 pr-3">{row.provider || "—"}</td>
                  <td className="py-2 pr-3">{row.returned_model || row.requested_model || "—"}</td>
                  <td className="py-2 pr-3">{row.brief || "—"}</td>
                  <td className="py-2 pr-3">
                    {row.editorial ? `reviewed ${row.editorial_basis || ""}`.trim() : "—"}
                    {row.editorial ? <div className="text-[10px] text-[#8B8378]">{row.editorial_outcome || ""}</div> : null}
                  </td>
                  <td className="py-2 pr-3">
                    {row.state !== "complete" ? (
                      <span className="text-[#8B8378]">not produced</span>
                    ) : row.valid ? (
                      <span style={{ color: "#213428" }}>valid</span>
                    ) : (
                      <span style={{ color: "#A33A2B" }}>
                        failed{typeof row.violation_count === "number" ? ` (${row.violation_count})` : ""}
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {scored ? `${scored.total}` : disqualified ? "disqualified" : "—"}
                  </td>
                  <td className="py-2 pr-3">
                    {formatMs(row.generation_ms)}
                    {row.editorial_ms ? <div className="text-[10px] text-[#8B8378]">+{formatMs(row.editorial_ms)}</div> : null}
                  </td>
                  <td className="py-2">{formatCost(row.cost)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}