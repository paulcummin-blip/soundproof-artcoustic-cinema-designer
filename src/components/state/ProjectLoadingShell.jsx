import React from "react";

// ProjectGate owns readiness. Keep the normal opening state quiet even on a
// slow connection. Recovery appears only when the gate permits a fresh attempt.
export default function ProjectLoadingShell({ phase, retryAvailable, onRetry }) {
  const stopped = phase === "still-restoring" && retryAvailable && typeof onRetry === "function";
  return (
    <div role="status" aria-live="polite" style={{
      minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center",
      flexDirection: "column", gap: 12, padding: 24, textAlign: "center",
      fontFamily: "'Didact Gothic', 'Century Gothic', sans-serif", fontSize: 16,
      background: "#F5F4F0", color: "#213428",
    }}>
      {stopped ? (
        <>
          <span>This project is taking longer to open.</span>
          <button type="button" onClick={onRetry}
            className="px-3 py-2 font-semibold underline underline-offset-4">
            Try again
          </button>
        </>
      ) : "Loading"}
    </div>
  );
}
