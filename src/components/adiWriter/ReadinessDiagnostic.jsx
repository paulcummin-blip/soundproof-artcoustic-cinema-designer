import React from "react";
import { Button } from "@/components/ui/button";

/**
 * ReadinessDiagnostic
 * -------------------
 * ADI-WRITER-02B.1. The compact report shown when the readiness check is rejected.
 *
 * It states only what the response established: the operation, the HTTP status, a
 * function-issued code and explanation, the request id, the environment, and whether
 * this browser recognises the signed-in user as a master administrator. When the
 * origin cannot be established it says so instead of naming a cause.
 *
 * Retry repeats the readiness check alone: it creates no round, generates no version
 * and makes no writing request.
 */

const ENVIRONMENT_LABEL = {
  preview: "Preview",
  production: "Production",
  unknown: "Not established",
};

const FRONTEND_LABEL = {
  session_role_admin: "Yes — session role is administrator",
  master_admin_capability: "Yes — master administrator capability",
  none: "No",
  unknown: "Not read",
};

function Fact({ label, value, tone = "default" }) {
  if (value === null || value === undefined || value === "") return null;
  const color = tone === "alert" ? "#A33A2B" : "#213428";
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">{label}</dt>
      <dd className="mt-1 text-sm leading-snug" style={{ color }}>
        {value}
      </dd>
    </div>
  );
}

export default function ReadinessDiagnostic({ diagnostic, onRetry, retrying = false }) {
  if (!diagnostic) return null;
  const refused = diagnostic.classification === "backend_refusal";
  const accent = refused ? "#A33A2B" : "#625143";
  const surface = refused ? "#FBEDEA" : "#F6F3EE";
  const border = refused ? "#E7C9C2" : "#DCDBD6";

  return (
    <section
      className="mb-4 rounded-lg border px-5 py-4"
      style={{ borderColor: border, background: surface }}
      role="alert"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-[0.08em]" style={{ color: accent }}>
            {diagnostic.operation} failed
          </h2>
          <p className="mt-1 text-xs uppercase tracking-[0.06em] text-[#8B8378]">
            {diagnostic.classificationLabel}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={onRetry}
          disabled={retrying}
          className="min-h-[36px] bg-white"
        >
          {retrying ? "Checking…" : "Retry readiness"}
        </Button>
      </div>

      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#3E4349]">{diagnostic.statement}</p>

      <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Fact label="Operation" value={`${diagnostic.operation}${diagnostic.action ? ` (${diagnostic.action})` : ""}`} />
        <Fact label="HTTP status" value={diagnostic.status ?? "Not returned"} tone={diagnostic.status >= 400 ? "alert" : "default"} />
        <Fact label="Function code" value={diagnostic.backendCode || "None issued"} />
        <Fact label="Environment" value={ENVIRONMENT_LABEL[diagnostic.environment] || "Not established"} />
        <Fact
          label="Frontend administrator"
          value={FRONTEND_LABEL[diagnostic.frontendMasterAdminBasis] || (diagnostic.frontendMasterAdmin ? "Yes" : "No")}
          tone={diagnostic.frontendMasterAdmin ? "default" : "alert"}
        />
        <Fact label="Server access resolution" value={diagnostic.accessReason ? `${diagnostic.accessReasonLabel} (${diagnostic.accessReason})` : null} />
        <Fact label="Resolved access level" value={diagnostic.accessLevel} />
        <Fact label="Request ID" value={diagnostic.requestId || "Not returned"} />
        <Fact label="Function version" value={diagnostic.functionVersion || "Not specified"} />
        <Fact label="Backend" value={diagnostic.backendHost} />
      </dl>

      <p className="mt-4 text-xs leading-relaxed text-[#8B8378]">
        Retry repeats this readiness check only. It creates no comparison round, generates no version and makes no
        writing request.
      </p>
    </section>
  );
}