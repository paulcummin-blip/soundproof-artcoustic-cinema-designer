// SharedProjectReadOnlyBanner.jsx
// --------------------------------
// SHARE-01: an unobtrusive read-only banner shown at the top of the
// System Designer when a shared project is open. The originating dealer
// retains ownership; the recipient can view but not modify the design.

import React from "react";
import { useCanonicalProject } from "@/components/state/projectHydrationStore";
import { isSharedProject, getSharedSummary } from "@/components/state/sharedProjectStore";
import { getEditingControlState } from "@/components/state/editingControlStore";

const FONT_BODY = "'Didact Gothic', 'Century Gothic', sans-serif";

export default function SharedProjectReadOnlyBanner() {
  const hydration = useCanonicalProject();
  const projectId = hydration.projectId;

  if (!projectId || !isSharedProject(projectId)) return null;

  // SHARE-02B: when the editing control banner is showing (editing, in_use,
  // expired, or error), defer to it and suppress the read-only banner.
  const ecState = getEditingControlState();
  if (["editing", "in_use", "expired", "error", "acquiring", "syncing", "verifying"].includes(ecState.status)) return null;

  const summary = getSharedSummary(projectId);
  const originatingAccount = summary?.originating_account || "another account";

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "8px 16px",
        background: "rgba(63,90,74,0.06)",
        borderBottom: "1px solid rgba(63,90,74,0.2)",
        fontFamily: FONT_BODY,
        fontSize: 13,
        color: "#3F5A4A",
        fontWeight: 500,
      }}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
      <span>
        Shared by{" "}
        <strong style={{ fontWeight: 700 }}>{originatingAccount}</strong>
        {" — "}
        read-only. Changes are not saved.
      </span>
    </div>
  );
}