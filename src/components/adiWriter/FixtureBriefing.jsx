import React from "react";

/**
 * FixtureBriefing
 * ---------------
 * What the writers will be told, stated before anything is generated: the verified
 * engineering facts, the customer's own brief, and the reasons the project records
 * for its design. The reviewer checks the input here, not afterwards.
 */
export default function FixtureBriefing({ fixtures, fixtureId, onChange, briefing, summary, disabled }) {
  const facts = [
    ["Room", summary?.room],
    ["Display", summary?.screen],
    ["Seating", summary?.seating],
    ["System", summary?.system],
  ].filter(([, value]) => Boolean(value));

  return (
    <section className="rounded-lg border border-[#DCDBD6] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-[#625143]">The comparison</h2>
        <label className="flex items-center gap-2 text-sm text-[#3E4349]">
          <span className="text-xs uppercase tracking-[0.06em] text-[#8B8378]">Cinema</span>
          <select
            value={fixtureId}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            className="min-h-[40px] rounded-md border border-[#DCDBD6] bg-white px-3 text-sm text-[#213428] disabled:opacity-60"
          >
            {fixtures.map((fixture) => (
              <option key={fixture.id} value={fixture.id}>
                {fixture.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {facts.length > 0 && (
        <dl className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">{label}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-[#3E4349]">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {Array.isArray(summary?.products) && summary.products.length > 0 && (
        <div className="mt-4">
          <div className="text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">Loudspeakers</div>
          <ul className="mt-1 grid grid-cols-1 gap-1 text-sm text-[#3E4349] md:grid-cols-2">
            {summary.products.map((product) => (
              <li key={product}>{product}</li>
            ))}
          </ul>
        </div>
      )}

      {Array.isArray(summary?.results) && summary.results.length > 0 && (
        <div className="mt-4">
          <div className="text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">Assessed results</div>
          <ul className="mt-1 grid grid-cols-1 gap-1 text-sm text-[#3E4349] md:grid-cols-2">
            {summary.results.map((result) => (
              <li key={result}>{result}</li>
            ))}
          </ul>
        </div>
      )}

      {briefing?.customer_brief && (
        <div className="mt-5 border-l-4 border-[#213428] pl-4">
          <div className="text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">The customer&rsquo;s brief</div>
          <p className="mt-1 text-sm leading-relaxed text-[#3E4349]">{briefing.customer_brief}</p>
        </div>
      )}

      {Array.isArray(briefing?.design_decisions) && briefing.design_decisions.length > 0 && (
        <div className="mt-5">
          <div className="text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">Recorded design intentions</div>
          <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-[#3E4349]">
            {briefing.design_decisions.map((decision) => (
              <li key={decision} className="flex gap-2">
                <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[#213428]" />
                <span>{decision}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}