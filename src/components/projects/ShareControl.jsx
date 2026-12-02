// ShareControl.jsx
// ----------------
// SHARE-01 / SHARE-03 pilot: the "Share with Artcoustic" / "Stop sharing"
// control rendered inside the owner's existing project card, below the
// Edit/Archive/Delete row and above Project Assets.
//
// Uses the existing `projectSharePilot` backend function for grant, revoke
// and status checks. Renders for any pilot project the current user owns;
// the backend authorises the session per pair.

import React, { useState, useCallback, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { isPilotProject, setGrantActiveProject } from "@/components/state/sharedProjectStore";

const BRAND = {
  accent: "#213428",
  border: "#D9D5CE",
  bg: "#FFFFFF",
  subtext: "#625143",
  shared: "#3F5A4A",
};

export default function ShareControl({ projectId }) {
  // Render only for pilot projects. The backend authorises the session per
  // pair, so a non-owner seeing a pilot project card still cannot share it.
  if (!isPilotProject(projectId)) return null;
  return <ShareControlInner projectId={projectId} />;
}

function ShareControlInner({ projectId }) {
  const [active, setActive] = useState(null); // null = unknown, true/false = grant state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const invokePilot = useCallback((action) => {
    return base44.functions.invoke("projectSharePilot", {
      action,
      project_id: projectId,
    });
  }, [projectId]);

  const checkStatus = useCallback(async () => {
    try {
      const res = await invokePilot("status");
      const isActive = res?.data?.active === true;
      setActive(isActive);
      setGrantActiveProject(projectId, isActive);
    } catch {
      setActive(false);
      setGrantActiveProject(projectId, false);
    }
  }, [invokePilot, projectId]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  async function handleShare() {
    setBusy(true);
    setError(null);
    try {
      const res = await invokePilot("grant");
      const isActive = res?.data?.active === true;
      setActive(isActive);
      setGrantActiveProject(projectId, isActive);
    } catch (err) {
      setError(err?.response?.data?.error || "Failed to share.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke() {
    setBusy(true);
    setError(null);
    try {
      const res = await invokePilot("revoke");
      const isActive = res?.data?.active === false || !res?.data?.active;
      setActive(isActive);
      setGrantActiveProject(projectId, isActive);
    } catch (err) {
      setError(err?.response?.data?.error || "Failed to revoke.");
    } finally {
      setBusy(false);
    }
  }

  if (active === null) return null;

  return (
    <div style={{ marginTop: 2 }}>
      {active ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              borderRadius: 999,
              border: `1px solid ${BRAND.shared}`,
              background: "rgba(63,90,74,0.08)",
              fontSize: 11,
              fontWeight: 600,
              color: BRAND.shared,
              letterSpacing: "0.02em",
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 7,
                background: BRAND.shared,
              }}
              aria-hidden
            />
            Shared with Artcoustic
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={handleRevoke}
            style={{
              padding: "4px 10px",
              borderRadius: 6,
              border: `1px solid ${BRAND.border}`,
              background: BRAND.bg,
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
          onClick={handleShare}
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