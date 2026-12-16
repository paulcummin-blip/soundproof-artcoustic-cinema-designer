import React, { useState, useEffect, useSyncExternalStore } from "react";
import { base44 } from "@/api/base44Client";
import { getAgeDays, formatAge } from "@/components/utils/projectAge";
import { DEFAULT_STATUSES, normalizeStatusId } from "@/components/projects/statusDefaults";
import OpenVersionDropdown from "@/components/versions/OpenVersionDropdown";
import { projectProposalsPath } from "@/components/proposal/proposalRoutes";
import ProjectIdentityLine from "@/components/projects/ProjectIdentityLine";
import { dolbySystemLabel } from "@/shared/systemFormat";
import AdminAccountBanner from "@/components/projects/AdminAccountBanner";
import ProjectAssetsSection from "@/components/projectAssets/ProjectAssetsSection";
import ShareControl from "@/components/projects/ShareControl";
import SharedProjectBadge from "@/components/projects/SharedProjectBadge";
import DealerOriginBanner from "@/components/projects/DealerOriginBanner";
import { getProjectEditingAvailable, recheckEditingAvailable } from "@/components/state/projectEditingStatusStore";
import { isGrantActive, subscribeGrantActive, getGrantActiveVersion } from "@/components/state/sharedProjectStore";
import ProjectEditingStatusNotice from "@/components/projects/ProjectEditingStatusNotice";

// Refined prototype card — lighter, calmer, more architectural.
// Only used for the "Bass Test" project to assess the design before rollout.

const BRAND = {
  text: "#1B1A1A",
  subtext: "#625143",
  muted: "#8B8378",
  border: "#E2DED7",
  card: "#FBFAF8",
  accent: "#213428",
  btn: "#213428",
  btnText: "#FFFFFF",
  btnGhost: "#FFFFFF",
  btnGhostBorder: "#D9D5CE",
};

const STATUS_COLORS = {
  live: "#3F5A4A",
  prospective: "#625143",
  lost: "#6B3218",
  completed: "#BEB6AC",
};

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Determine if a hex colour is dark enough for readable white text.
// If not, return a darkened version so the Open Project button always
// works as a primary action with white text regardless of status colour.
function getReadableButtonColor(hex) {
  const h = hex.replace("#", "");
  let r = parseInt(h.substring(0, 2), 16);
  let g = parseInt(h.substring(2, 4), 16);
  let b = parseInt(h.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#213428";
  // Perceptual luminance (Rec. 601 weights)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum < 0.4) return hex;
  // Too light — darken by mixing toward black
  const f = 0.5;
  r = Math.round(r * f);
  g = Math.round(g * f);
  b = Math.round(b * f);
  const toHex = (n) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Ensure a colour is dark enough to read as text on a white/light background.
// Used for the status pill label so it always follows the status colour
// (darkened only when the chosen colour is too light for text).
function getReadableTextColor(hex) {
  const h = hex.replace("#", "");
  let r = parseInt(h.substring(0, 2), 16);
  let g = parseInt(h.substring(2, 4), 16);
  let b = parseInt(h.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#1B1A1A";
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum < 0.5) return hex;
  const f = 0.6;
  r = Math.round(r * f);
  g = Math.round(g * f);
  b = Math.round(b * f);
  const toHex = (n) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Slightly darken a hex colour for hover states
function darkenHex(hex, factor = 0.85) {
  const h = hex.replace("#", "");
  let r = parseInt(h.substring(0, 2), 16);
  let g = parseInt(h.substring(2, 4), 16);
  let b = parseInt(h.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return hex;
  r = Math.round(r * factor);
  g = Math.round(g * factor);
  b = Math.round(b * factor);
  const toHex = (n) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function getStatusColorLocal(status, statuses) {
  const key = normalizeStatusId(status);
  if (statuses && statuses.length) {
    const def = statuses.find((s) => s.status_id === key);
    if (def?.color) return def.color;
  }
  return STATUS_COLORS[key] || BRAND.muted;
}

// Build the system summary line from existing project data.
// Shows only the system format (e.g. "Dolby Atmos 5.1.4"). No RP22 levels,
// P2/L results, or compliance fragments — those belong in the report.
function buildSystemSummary(p, dolbyLabelMap) {
  if (!p.dolby_config) return "";
  // The format the card states is the design's own: bed channels . ACTIVE
  // subwoofers . overhead channels, from the one shared format authority. The
  // stored label map remains the fallback for a format that states no layout.
  const stated = dolbySystemLabel({
    layout: p.dolby_config,
    subwooferInstances: p.subwooferInstances,
    frontSubsCfg: p.front_subs_cfg,
    rearSubsCfg: p.rear_subs_cfg,
  });
  if (stated) return stated;
  const label = dolbyLabelMap[p.dolby_config] || p.dolby_config;
  // Labels may carry RP22 fragments (e.g. "7.1.4 Atmos — P2 - L2").
  // Extract just the format number + "Atmos" and normalise to
  // "Dolby Atmos 7.1.4", discarding any trailing RP22/result text.
  const match = label.match(/^(\d+(?:\.\d+)*)\s*Atmos/i);
  if (match) return `Dolby Atmos ${match[1]}`;
  // Non-Atmos surround formats (e.g. "5.1 Surround — P2 - L1")
  const surroundMatch = label.match(/^(\d+(?:\.\d+)*)\s*Surround/i);
  if (surroundMatch) return `${surroundMatch[1]} Surround`;
  // Fallback: strip any RP22-level fragments from the raw label
  return label.replace(/\s*[—-]\s*(P\d+|L[1-4]|Minimum|Recommended|Rec)\b.*$/i, "").trim();
}

// Build the supporting detail line from existing project data.
function buildSupportingDetail(p) {
  const parts = [];
  if (p.target_spl != null) {
    parts.push(`Target SPL ${p.target_spl} dB`);
  }
  const ageDays = getAgeDays(p.createdAt);
  if (ageDays != null) {
    parts.push(formatAge(ageDays));
  }
  return parts.join(" · ");
}

export default function ProjectCardPrototype({
  p,
  isAdmin = false,
  onEdit,
  onArchive,
  onUnarchive,
  statuses,
  activeStatuses,
  dolbyLabelMap,
  projectActions,
  startHoldDelete,
  cancelHoldDelete,
  holdProgress,
  setProjects,
  // Version data (page-level, batch-loaded — no per-card fetching)
  versions,
  activeVersionId,
  onSwitchVersion,
  onCreateVersion,
  versionsLoading,
  // Same-slot groups that could not be resolved — passed straight through to the
  // version menu so nothing is hidden from the designer.
  collisions = [],
  // Master-Admin-only account filter: the account banner becomes a clickable
  // toggle. accountInteractive enables the click; accountSelected marks the
  // active filter; onToggleAccountFilter switches the Projects page filter.
  accountInteractive = false,
  accountSelected = false,
  onToggleAccountFilter = null,
  // Master-Admin-only: the full name of the individual who created the project
  // (resolved from created_by_id). null for historic projects without verified
  // creator attribution — the banner then shows the account name alone.
  createdByName = null,
  // SHARE-01 shared-project context. When isSharedRecipient is true, this card
  // represents a project shared with the current user by another account; the
  // card shows the originating dealer and a read-only badge, and hides
  // ownership-management actions. originatingAccountName carries the verified
  // dealer name from the grant-authorised list action. canShare is true only
  // for the pilot owner's own pilot project card, enabling the Share control.
  isSharedRecipient = false,
  viewerIsPilotRecipient = false,
  originatingAccountName = null,
  canShare = false,
  // SHARE-02C: 'owner' | 'recipient' | null — the participant currently holding
  // editing control on this pilot project (null when nobody is editing).
  editingHolder = null,
}) {
  const reconciling = editingHolder === "reconciling";
  // The card is outside System Designer. A holder, even on the same dealer
  // account in another tab, already owns the one active design session.
  const inUse = editingHolder === "owner" || editingHolder === "recipient";
  const holderName = editingHolder === "recipient" ? "Artcoustic" : originatingAccountName || p.dealer_name || "The dealer";
  // SHARE-02M: authoritative editing status (server "holder" read), not a static label.
  useSyncExternalStore(subscribeGrantActive, getGrantActiveVersion, getGrantActiveVersion);
  // UI-03: owner card for a project the dealer is actively sharing with Artcoustic.
  const sharedOut = canShare && !isSharedRecipient && isGrantActive(p.id);
  const editingAvailable = getProjectEditingAvailable(p.id);
  const sharedEditingLabel = editingAvailable === null ? null
    : !editingAvailable ? "Read-only"
    : reconciling ? "Editing temporarily unavailable"
    : inUse ? `In use by ${holderName}`
    : "Editing available";
  const prog = holdProgress[p.id] || 0;

  const [localStatus, setLocalStatus] = useState(p.status);
  const [statusError, setStatusError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setLocalStatus(p.status);
  }, [p.status]);

  async function handleStatusChange(newStatus) {
    const prevStatus = localStatus;
    setLocalStatus(newStatus);
    setStatusError(null);
    setIsSaving(true);
    try {
      await base44.entities.Project.update(p.id, { project_status: newStatus });
      setProjects((arr) =>
        arr.map((proj) =>
          proj.id === p.id ? { ...proj, status: newStatus } : proj
        )
      );
    } catch (err) {
      console.error("[Projects] Failed to update status:", err);
      setLocalStatus(prevStatus);
      setStatusError("Failed to update status");
      setTimeout(() => setStatusError(null), 3000);
    } finally {
      setIsSaving(false);
    }
  }

  const statusColor = isSharedRecipient && p.statusColor
    ? p.statusColor
    : getStatusColorLocal(localStatus, isSharedRecipient ? [] : statuses);
  const sharedStatusLabel = p.statusLabel
    || DEFAULT_STATUSES.find(status => status.status_id === localStatus)?.label
    || localStatus;
  // Pill text follows the status colour, darkened only when too light for
  // readable text on the white pill background.
  const pillTextColor = getReadableTextColor(statusColor);
  // Open Project button uses the status colour, darkened if too light for
  // readable white text, so it always reads as a clear primary action.
  const openBtnColor = getReadableButtonColor(statusColor);
  const openBtnHover = darkenHex(openBtnColor, 0.85);
  // Arrow section is a subtly darker shade of the main button colour.
  const openArrowColor = darkenHex(openBtnColor, 0.92);

  const systemSummary = buildSystemSummary(p, dolbyLabelMap);
  const supportingDetail = buildSupportingDetail(p);

  return (
    <div
      style={{
        background: BRAND.card,
        border: `1px solid ${BRAND.border}`,
        borderRadius: 8,
        transition: "box-shadow 0.2s ease, border-color 0.2s ease",
        // UI-01: three shared grid rows (details / Open / lower controls) so the
        // Open button lines up across every card in a row of the Projects grid.
        display: "grid",
        gridRow: "span 3",
        gridTemplateRows: "subgrid",
        rowGap: 0,
        marginBottom: 16,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.04)";
        e.currentTarget.style.borderColor = "#D5D0C8";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.boxShadow = "none";
        e.currentTarget.style.borderColor = BRAND.border;
      }}
    >
      {/* Row 1 of the card grid: accent, banner and project details */}
      <div style={{ display: "flex", flexDirection: "column" }}>
      {/* Thin top accent line — uses the status colour for all statuses */}
      <div
        style={{
          height: 3,
          width: "100%",
          background: statusColor,
        }}
      />

      {/* Admin-only account ownership banner — above the project title.
          Master Admin only sees the clickable account filter; every other
          admin and all dealers see the static label. */}
      {sharedOut && <DealerOriginBanner sharedOut />}
      {(isSharedRecipient || viewerIsPilotRecipient) && (
        <DealerOriginBanner shared={isSharedRecipient} dealerName={originatingAccountName} />
      )}
      {isAdmin && !isSharedRecipient && !viewerIsPilotRecipient && (
        <AdminAccountBanner
          accountId={p.account_id}
          account={p.account}
          interactive={accountInteractive}
          selected={accountSelected}
          onClick={onToggleAccountFilter}
          createdByName={createdByName}
        />
      )}

      <div
        style={{
          padding: "22px 22px 0",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        {/* 1. Project name */}
        <div>
          <div
            style={{
              fontSize: 17,
              fontWeight: 600,
              color: BRAND.text,
              lineHeight: 1.3,
              letterSpacing: "-0.01em",
            }}
          >
            {p.name || "Untitled Project"}
          </div>

          {/* 2. Client · Reference — one identity block, same source and wording
              as the sidebar and the Room Designer header. The project name is
              the heading above, so no Project row is repeated here. */}
          <ProjectIdentityLine
            orientation="stacked"
            fontSize={13}
            color={BRAND.subtext}
            style={{ marginTop: 5 }}
            client={p.client}
            reference={p.project_reference}
          />

          {/* Dealer-facing creator attribution: the individual who created this
              project, stamped at creation. Hidden for admins (the account-owner
              banner carries it) and when no verified creator is available. */}
          {!isAdmin && createdByName && (
            <div style={{
              marginTop: 6,
              fontSize: 12,
              color: BRAND.subtext,
              letterSpacing: "0.01em",
            }}>
              Created by{" "}
              <span style={{ fontWeight: 600, color: BRAND.text }}>
                {createdByName}
              </span>
            </div>
          )}
        </div>

        {/* 3. System summary */}
        {systemSummary && (
          <div
            style={{
              fontSize: 13,
              color: BRAND.text,
              fontWeight: 500,
              lineHeight: 1.4,
            }}
          >
            {systemSummary}
          </div>
        )}

        {/* 4. Supporting detail */}
        {supportingDetail && (
          <div
            style={{
              fontSize: 12,
              color: BRAND.muted,
              fontWeight: 400,
              lineHeight: 1.4,
            }}
          >
            {supportingDetail}
          </div>
        )}

        {/* 5. Status — recipients see the saved status without editing it. */}
        {isSharedRecipient && sharedStatusLabel && (
          <span style={{ alignSelf: "flex-start", padding: "4px 12px", borderRadius: 999,
            border: `1px solid ${statusColor}`, color: pillTextColor, fontSize: 12, fontWeight: 600 }}>
            {sharedStatusLabel}
          </span>
        )}
        {!isSharedRecipient && (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <select
            value={localStatus}
            onChange={(e) => handleStatusChange(e.target.value)}
            disabled={isSaving}
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "4px 28px 4px 12px",
              borderRadius: 999,
              border: `1px solid ${statusColor}`,
              background: "#FFFFFF",
              fontSize: 12,
              fontWeight: 600,
              color: pillTextColor,
              cursor: "pointer",
              appearance: "none",
              WebkitAppearance: "none",
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'%3E%3Cpath fill='${encodeURIComponent(pillTextColor)}' d='M5 7L1 3h8z'/%3E%3C/svg%3E")`,
              backgroundRepeat: "no-repeat",
              backgroundPosition: "right 10px center",
              opacity: isSaving ? 0.6 : 1,
              outline: "none",
            }}
          >
            {(() => {
              const opts = activeStatuses.slice();
              const curId = normalizeStatusId(localStatus);
              if (curId && !opts.some((s) => s.status_id === curId)) {
                const archived = statuses.find((s) => s.status_id === curId);
                if (archived) opts.push(archived);
              }
              return opts.map((s) => (
                <option key={s.status_id} value={s.status_id}>
                  {s.label}
                </option>
              ));
            })()}
          </select>
          {statusError && (
            <span style={{ fontSize: 11, color: "#B23A3A" }}>{statusError}</span>
          )}
        </div>
        )}

      </div>
      </div>

      {/* Row 2 of the card grid: Open ▼ — same position on every card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: "24px 22px 0",
          }}
        >
          {/* Open ▼ — full width */}
          <OpenVersionDropdown
            projectId={p.id}
            projectName={p.name}
            versions={versions}
            activeVersionId={activeVersionId}
            onSwitchVersion={onSwitchVersion}
            onCreateVersion={onCreateVersion}
            loading={versionsLoading}
            buttonColor={openBtnColor}
            arrowColor={openArrowColor}
            collisions={collisions}
            readOnly={isSharedRecipient}
            blocked={inUse || reconciling}
            checkAvailability={inUse && editingAvailable === true ? recheckEditingAvailable : null}
          />

          {reconciling && (
            <ProjectEditingStatusNotice
              title="A recent save is being confirmed"
              detail="Editing is unavailable until it has been safely reconciled."
            />
          )}
          {sharedOut && !inUse && !reconciling && editingAvailable === true && (
            <div style={{ fontSize: 12, color: "#2F6B45", fontWeight: 500 }}>Editing available</div>
          )}
          {inUse && (
            <ProjectEditingStatusNotice locked title="Project in use"
              detail={editingAvailable === true ? `Select Open to check whether ${holderName} has finished.` : `${holderName} is currently working on this design.`} />
          )}

        </div>

      {/* Row 3 of the card grid: lower controls (reserved, no placeholders) */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          padding: "8px 22px 18px",
        }}
      >
          {/* Edit · Archive · Delete (hidden for shared recipients) */}
          {!isSharedRecipient ? (
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => onEdit && onEdit(p)}
              style={{
                flex: 1,
                padding: "8px 12px",
                borderRadius: 6,
                border: `1px solid ${BRAND.btnGhostBorder}`,
                background: BRAND.btnGhost,
                color: BRAND.subtext,
                fontSize: 13,
                fontWeight: 500,
                cursor: "pointer",
                transition: "border-color 0.15s ease, color 0.15s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = "#C5C0B8";
                e.currentTarget.style.color = BRAND.text;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = BRAND.btnGhostBorder;
                e.currentTarget.style.color = BRAND.subtext;
              }}
            >
              Edit
            </button>

            {p.lifecycleStatus === "Archived" ? (
              <button
                type="button"
                onClick={() => onUnarchive && onUnarchive()}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 6,
                  border: `1px solid ${BRAND.btnGhostBorder}`,
                  background: BRAND.btnGhost,
                  color: BRAND.subtext,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                  transition: "border-color 0.15s ease, color 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "#C5C0B8";
                  e.currentTarget.style.color = BRAND.text;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = BRAND.btnGhostBorder;
                  e.currentTarget.style.color = BRAND.subtext;
                }}
              >
                Unarchive
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onArchive && onArchive()}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 6,
                  border: `1px solid ${BRAND.btnGhostBorder}`,
                  background: BRAND.btnGhost,
                  color: BRAND.subtext,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                  transition: "border-color 0.15s ease, color 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "#C5C0B8";
                  e.currentTarget.style.color = BRAND.text;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = BRAND.btnGhostBorder;
                  e.currentTarget.style.color = BRAND.subtext;
                }}
              >
                Archive
              </button>
            )}

            <button
              type="button"
              onMouseDown={() => startHoldDelete(p.id)}
              onMouseUp={() => cancelHoldDelete(p.id)}
              onMouseLeave={() => cancelHoldDelete(p.id)}
              style={{
                flex: 1,
                position: "relative",
                padding: "8px 12px",
                borderRadius: 6,
                border: `1px solid ${BRAND.btnGhostBorder}`,
                background: BRAND.btnGhost,
                color: BRAND.muted,
                fontSize: 13,
                fontWeight: 500,
                cursor: "pointer",
                overflow: "hidden",
                transition: "border-color 0.15s ease, color 0.15s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = "#C5C0B8";
                e.currentTarget.style.color = BRAND.subtext;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = BRAND.btnGhostBorder;
                e.currentTarget.style.color = BRAND.muted;
              }}
              aria-label="Hold to delete project"
              title="Hold to delete (safety)"
            >
              <span>Delete</span>
              <span
                style={{
                  position: "absolute",
                  left: 0,
                  bottom: 0,
                  height: 2,
                  width: `${Math.round(prog * 100)}%`,
                  background: BRAND.muted,
                  transition: "width 60ms linear",
                }}
                aria-hidden
              />
            </button>
          </div>
          ) : (
            <SharedProjectBadge statusLabel={sharedEditingLabel} />
          )}

          {/* SHARE-01: Share with Artcoustic control (owner's pilot project only).
              Placed below Edit/Archive/Delete and above Project Assets. */}
          {canShare && <ShareControl projectId={p.id} />}

        {/* Project Assets — available for owned projects only. Shared
            recipients cannot access project assets through RLS. */}
        {!isSharedRecipient && (
          <a
            href={projectProposalsPath(p.id)}
            style={{
              display: "block",
              marginTop: 8,
              fontSize: 13,
              fontWeight: 500,
              color: BRAND.subtext,
              textDecoration: "underline",
              textUnderlineOffset: 3,
            }}
          >
            Client Proposals
          </a>
        )}
        {!isSharedRecipient && (
          <div style={{ marginTop: 8 }}>
            <ProjectAssetsSection projectId={p.id} projectName={p.name} compact project={p} />
          </div>
        )}
      </div>
    </div>
  );
}