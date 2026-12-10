// EditingControlBanner.jsx
// -------------------------
// SHARE-02 messaging for the System Designer. Shows one of three states:
//
// 1. Editing control held (recipient):
//    "Shared by [Dealer name] — you have editing control. Changes are saved to
//    the dealer's project."
//
// 2. Project in use by another editor:
//    "Project in use — [Name] is currently working on this project."
//    "You can view the saved design, but editing will become available when
//    they have finished."
//    Action: Return to Projects
//
// 3. Editing control lost (expired or error):
//    "Editing control has been lost — [reason]. Further edits and saves are
//    prevented. Your unsaved work is preserved."

import React from "react";
import { useCanonicalProject } from "@/components/state/projectHydrationStore";
import { isSharedProject, getSharedSummary, isSharedEditingProject } from "@/components/state/sharedProjectStore";
import { useEditingControlState } from "@/components/roomdesigner/useEditingControl";

const FONT_BODY = "'Didact Gothic', 'Century Gothic', sans-serif";
const GREEN = "#3F5A4A";
const GREEN_BG = "rgba(63,90,74,0.06)";
const GREEN_BORDER = "rgba(63,90,74,0.2)";
const AMBER = "#7A5B22";
const AMBER_BG = "rgba(122,91,34,0.06)";
const AMBER_BORDER = "rgba(122,91,34,0.2)";
const RED = "#B23A3A";
const RED_BG = "rgba(178,58,58,0.06)";
const RED_BORDER = "rgba(178,58,58,0.2)";

function holderName(holderInfo, summary) {
  if (!holderInfo) return "Another editor";
  if (holderInfo.label) return holderInfo.label;
  // The holder's actor is a user ID. We don't have a name lookup here, so
  // use the originating account name from the summary when available.
  const account = summary?.originating_account;
  return account || "Another editor";
}

export default function EditingControlBanner() {
  const hydration = useCanonicalProject();
  const projectId = hydration.projectId;
  const ecState = useEditingControlState();

  if (!projectId) return null;
  if (!isSharedEditingProject(projectId) && !(ecState.projectId === String(projectId) && ecState.status === "in_use")) return null;
  if (ecState.ordinaryOwner && ecState.status === "editing") return null;

  const summary = getSharedSummary(projectId);
  const isRecipient = isSharedProject(projectId);
  const originatingAccount = summary?.originating_account || "the dealer";

  // Status: editing — show "you have editing control"
  if (ecState.status === "editing") {
    if (isRecipient) {
      return (
        <div style={{
          display: "flex", alignItems: "center", gap: 10,
          padding: "8px 16px",
          background: GREEN_BG, borderBottom: `1px solid ${GREEN_BORDER}`,
          fontFamily: FONT_BODY, fontSize: 13, color: GREEN, fontWeight: 500,
        }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
          <span>
            Shared by <strong style={{ fontWeight: 700 }}>{originatingAccount}</strong>
            {" — "}you have editing control. Changes are saved to the dealer's project.
          </span>
        </div>
      );
    }
    // Owner editing: subtle indicator
    return (
      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "8px 16px",
        background: GREEN_BG, borderBottom: `1px solid ${GREEN_BORDER}`,
        fontFamily: FONT_BODY, fontSize: 13, color: GREEN, fontWeight: 500,
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
        </svg>
        <span>Collaborative editing active — changes are saved with editing control.</span>
      </div>
    );
  }

  // Status: in_use — show "Project in use" with actions
  if (ecState.status === "in_use") {
    const name = holderName(ecState.holderInfo, summary);
    return (
      <div style={{
        padding: "12px 16px",
        background: AMBER_BG, borderBottom: `1px solid ${AMBER_BORDER}`,
        fontFamily: FONT_BODY, fontSize: 13, color: AMBER, fontWeight: 500,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <strong style={{ fontWeight: 700 }}>Project in use</strong>
        </div>
        <div style={{ marginBottom: 6 }}>
          This project is currently in use by {name}.
        </div>
        <div style={{ marginBottom: 8, opacity: 0.85 }}>
          You can open it when the current session has finished.
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <a href="/Projects" style={{
            padding: "5px 12px", borderRadius: 6,
            background: AMBER, color: "#fff", fontSize: 12, fontWeight: 600,
            textDecoration: "none",
          }}>
            Return to Projects
          </a>
        </div>
      </div>
    );
  }

  // Status: expired or error — show "editing control lost"
  if (ecState.status === "expired" || ecState.status === "error") {
    const reason = ecState.status === "expired"
      ? "Your editing session has expired"
      : `Editing control error: ${ecState.error || "unknown"}`;
    return (
      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "8px 16px",
        background: RED_BG, borderBottom: `1px solid ${RED_BORDER}`,
        fontFamily: FONT_BODY, fontSize: 13, color: RED, fontWeight: 500,
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <span>
          <strong style={{ fontWeight: 700 }}>Editing control lost</strong>
          {" — "}{reason}. Further edits and saves are prevented. Your unsaved work is preserved.
        </span>
      </div>
    );
  }

  // Status: verifying — temporary renewal failure, not a loss of authority
  if (ecState.status === "verifying") {
    return (
      <div role="status" style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "8px 16px",
        background: AMBER_BG, borderBottom: `1px solid ${AMBER_BORDER}`,
        fontFamily: FONT_BODY, fontSize: 13, color: AMBER, fontWeight: 500,
      }}>
        <span>
          <strong style={{ fontWeight: 700 }}>
            {ecState.saveOutcomeUnverified ? "Save outcome unverified" : "Re-verifying editing control"}
          </strong>
          {" — "}{ecState.saveOutcomeUnverified
            ? "Your work is preserved. Saving is paused until the previous save can be verified."
            : "Your work is preserved. Saving is paused and will resume automatically once confirmed."}
        </span>
      </div>
    );
  }

  // Status: acquiring — subtle loading indicator
  if (ecState.status === "acquiring") {
    return (
      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "8px 16px",
        background: GREEN_BG, borderBottom: `1px solid ${GREEN_BORDER}`,
        fontFamily: FONT_BODY, fontSize: 13, color: GREEN, fontWeight: 500,
      }}>
        <span>Acquiring editing control…</span>
      </div>
    );
  }

  return null;
}