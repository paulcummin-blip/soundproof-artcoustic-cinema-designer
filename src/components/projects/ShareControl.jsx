// ShareControl.jsx
// ----------------
// The "Share with Artcoustic" / "Stop sharing" control rendered inside an eligible
// dealer's own project card, below the Edit/Archive/Delete row and above Project
// Assets. Sharing is a standard feature for every Full Access dealer seat.
//
// Grant, revoke and status go through the existing `projectSharePilot` backend
// function, which re-authorises every request (account, seat, project ownership).
// The Projects page asks the server for each owned project's grant state once and
// records it in the shared store; this control reads that answer.

import React, { useState, useSyncExternalStore } from "react";
import { base44 } from "@/api/base44Client";
import {
  setGrantActiveProject, isGrantActive, isGrantKnown, subscribeGrantActive, getGrantActiveVersion,
} from "@/components/state/sharedProjectStore";

const BRAND = {
  accent: "#213428",
  border: "#D9D5CE",
  bg: "#FFFFFF",
  subtext: "#625143",
  shared: "#3F5A4A",
};

const failureMessage = (verb) => `Could not ${verb} this project. Please try again.`;

export default function ShareControl({ projectId }) {
  useSyncExternalStore(subscribeGrantActive, getGrantActiveVersion, getGrantActiveVersion);
  const active = isGrantActive(projectId);
  const known = isGrantKnown(projectId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function change(action, verb) {
    setBusy(true);
    setError(null);
    try {
      const res = await base44.functions.invoke("projectSharePilot", { action, project_id: projectId });
      setGrantActiveProject(projectId, res?.data?.active === true);
    } catch {
      setError(failureMessage(verb));
    } finally {
      setBusy(false);
    }
  }

  if (!known) return null;

  return (
    <div style={{ marginTop: 2 }}>
      {active ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => change("revoke", "stop sharing")}
            style={{
              padding: 0,
              border: "none",
              background: "transparent",
              textDecoration: "underline",
              textUnderlineOffset: 3,
              color: BRAND.subtext,
              fontSize: 12,
              fontWeight: 500,
              cursor: busy ? "default" : "pointer",
              opacity: busy ? 0.5 : 1,
            }}
          >
            Stop sharing
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => change("grant", "share")}
          style={{
            padding: "6px 12px",
            borderRadius: 6,
            border: `1px solid ${BRAND.border}`,
            background: BRAND.bg,
            color: BRAND.accent,
            fontSize: 12,
            fontWeight: 600,
            cursor: busy ? "default" : "pointer",
            opacity: busy ? 0.5 : 1,
          }}
        >
          Share with Artcoustic
        </button>
      )}
      {error && (
        <div style={{ marginTop: 4, fontSize: 11, color: "#B23A3A" }}>{error}</div>
      )}
    </div>
  );
}