import React from "react";

/**
 * EvaluationReadiness
 * -------------------
 * What the comparison can actually do, before anything is run: whether the direct
 * OpenAI credential is configured (never its value), the premium model this account
 * resolved, the Production writer's own model as the control, and how many
 * candidates can run. No request here is chargeable.
 */
export default function EvaluationReadiness({ plan }) {
  if (!plan) return null;
  const usable = (plan.candidates || []).filter((candidate) => candidate.verification?.usable).length;
  const total = (plan.candidates || []).length;

  const facts = [
    { label: "OpenAI credential", value: plan.openai_credential_configured ? "Configured" : "Not configured", ok: plan.openai_credential_configured },
    { label: "Premium OpenAI model", value: plan.openai_premium_model || "Not resolved", ok: Boolean(plan.openai_premium_model) },
    { label: "Production control", value: plan.production_writer_model || "Unknown", ok: Boolean(plan.production_writer_model) },
    { label: "Candidates ready", value: `${usable} of ${total}`, ok: usable >= 2 },
  ];

  return (
    <section className="rounded-lg border border-[#DCDBD6] bg-white p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-[#625143]">Provider readiness</h2>
        <span className="text-xs text-[#8B8378]">No chargeable request has been made</span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">{fact.label}</dt>
            <dd className="mt-1 text-sm font-semibold" style={{ color: fact.ok ? "#213428" : "#A33A2B" }}>
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
      {plan.openai_models_discovered ? (
        <p className="mt-4 text-xs text-[#625143]">
          {plan.openai_models_discovered} models listed by the account. Retention {plan.retention_days} days.
        </p>
      ) : null}
    </section>
  );
}