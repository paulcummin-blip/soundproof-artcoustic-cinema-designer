// src/components/versions/OpenVersionDropdown.jsx
//
// Split-button "Open Version | ▼" for project cards.
// PURE PRESENTATION COMPONENT — no network requests.
//
// Receives all version data and callbacks through props:
//   versions          — array of ProjectVersion records for this project
//   activeVersionId   — the active version's ID
//   onSwitchVersion   — async callback(versionId) → switches active version
//   onCreateVersion    — async callback(slotNumber, name) → creates new version
//   loading           — whether versions are still being loaded
//
// The Projects page owns all data fetching and mutation logic.

import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ChevronDown, Check, Plus, AlertCircle } from "lucide-react";
import { setActiveProjectId } from "@/components/state/project-session";
import { beginProjectHydration } from "@/components/state/projectHydrationStore";
import { beginOwnedOpen, invalidateProjectRead } from "@/components/state/projectReadCache";
import {
  truncateVersionName,
  NEW_VERSION_DEFAULT_NAME,
  findNextEmptySlot,
} from "@/lib/versionAuthority";
import VersionCollisionNotice from "./VersionCollisionNotice";

const BRAND = {
  text: "#1B1A1A",
  subtext: "#625143",
  border: "#DCDBD6",
  bg: "#FFFFFF",
  green: "#213428",
  btnBg: "#1B1A1A",
  btnText: "#FFFFFF",
  activeBg: "#E8E6E0",
  danger: "#B23A3A",
  dangerBg: "#FDF5F5",
};

const VERSION_CREATION_ENABLED = true;

export default function OpenVersionDropdown({
  projectId,
  projectName,
  versions,
  activeVersionId,
  onSwitchVersion,
  onCreateVersion,
  loading = false,
  // Status-coloured button. Defaults to the classic dark action when not
  // provided (backward compatibility for any caller that doesn't pass them).
  buttonColor = "#1B1A1A",
  arrowColor = "#1B1A1A",
  // Same-slot groups that could not be resolved: both records are kept and
  // listed, and the slot is flagged here for review.
  collisions = [],
  // SHARE-01: when true, the version menu shows existing versions only and
  // hides the "New Design Option" creation control (shared read-only projects).
  readOnly = false,
  // Both participants wait until the current designer has left.
  blocked = false,
  checkAvailability = null,
}) {
  const noCreate = readOnly;
  const checking = useRef(null);
  const [checkState, setCheckState] = useState("idle");
  const canRecheck = blocked && !!checkAvailability;
  const busy = checkState === "checking";
  useLayoutEffect(() => {
    setCheckState("idle");
    return () => { checking.current = null; };
  }, [projectId, activeVersionId, readOnly, loading, checkAvailability]);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);
  const dropdownRef = useRef(null);
  // The menu is portaled to document.body, so it is NOT a DOM child of
  // dropdownRef. The outside-click handler must also check this ref, or
  // every mousedown inside the menu closes it before the click fires.
  const menuRef = useRef(null);
  const [menuPos, setMenuPos] = useState(null);

  const versionList = versions || [];
  const nextEmptySlot = findNextEmptySlot(versionList);
  const canCreateVersion = nextEmptySlot !== null;

  // Measure button position when opening — menu renders as a floating
  // portal so it is never clipped by the card's overflow:hidden.
  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    const btn = dropdownRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    setMenuPos({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 220),
    });
  }, [open]);

  // Close on outside click or scroll/resize
  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e) {
      const inButton = dropdownRef.current && dropdownRef.current.contains(e.target);
      const inMenu = menuRef.current && menuRef.current.contains(e.target);
      if (!inButton && !inMenu) {
        setOpen(false);
      }
    }
    function handleClose() {
      setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("scroll", handleClose, true);
    window.addEventListener("resize", handleClose);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("scroll", handleClose, true);
      window.removeEventListener("resize", handleClose);
    };
  }, [open]);

  const navigateToDesigner = () => {
    const url = `/RoomDesigner?project=${encodeURIComponent(projectId)}`;
    if (readOnly) {
      // Revalidate this explicit open even when the same project is still active.
      invalidateProjectRead(projectId);
      beginProjectHydration(projectId, { name: projectName, reopen: true });
      navigate(`${url}&shared=1`);
      setActiveProjectId(projectId);
      return;
    }
    beginOwnedOpen();
    beginProjectHydration(projectId, { name: projectName, reopen: true });
    setActiveProjectId(projectId);
    navigate(url);
  };

  const handleSelect = async (version) => {
    if (blocked || loading) return;
    if (version.id !== activeVersionId && onSwitchVersion) {
      try {
        await onSwitchVersion(projectId, version.id);
      } catch (err) {
        console.error("[OpenVersionDropdown] Switch failed:", err);
      }
    }
    setOpen(false);
    navigateToDesigner();
  };

  const handleCreateNew = async () => {
    if (blocked || loading || !VERSION_CREATION_ENABLED || !onCreateVersion || noCreate) return;
    setCreateError(null);

    if (!canCreateVersion) {
      setCreateError("This project already contains the maximum of five design options.");
      return;
    }

    setCreating(true);
    try {
      await onCreateVersion(projectId, nextEmptySlot, NEW_VERSION_DEFAULT_NAME);

      setOpen(false);
      setActiveProjectId(projectId);
      // Pass rename intent via navigation state — transient, belongs to this
      // navigation event only. No sessionStorage, no banner.
      navigate(`/RoomDesigner?project=${encodeURIComponent(projectId)}`, {
        state: { renameVersion: true },
      });
    } catch (err) {
      console.error("[OpenVersionDropdown] Create version failed:", err);
      setCreateError(err?.message || "Failed to create design option.");
    } finally {
      setCreating(false);
    }
  };

  const handleMainClick = async () => {
    if (loading || checking.current || (blocked && !canRecheck)) return;
    if (!blocked) return navigateToDesigner();
    const request = {};
    checking.current = request;
    const current = () => checking.current === request;
    setCheckState("checking");
    const clear = await checkAvailability(projectId, current).catch(() => false);
    if (!current()) return;
    checking.current = null;
    setCheckState(clear ? "idle" : "unavailable");
    if (clear) navigateToDesigner();
  };

  const handleArrowClick = () => {
    if (loading || blocked) return;
    setOpen(!open);
  };

  return (
    <div ref={dropdownRef} className="relative inline-block text-left w-full">
      <div className="w-full flex items-stretch rounded-md overflow-hidden" style={{ background: blocked && !canRecheck ? "#F3F3F2" : buttonColor }}>
        {/* Main button — opens the active version immediately */}
        <button
          onClick={handleMainClick}
          disabled={loading || busy || (blocked && !canRecheck)}
          className="flex-1 flex items-center px-3 py-2 text-sm font-medium transition-all duration-200 disabled:opacity-50 hover:brightness-110"
          style={{
            color: blocked && !canRecheck ? "#8B8378" : BRAND.btnText,
            cursor: busy ? "wait" : blocked && !canRecheck ? "not-allowed" : undefined,
            fontFamily: "Didact Gothic, sans-serif",
            letterSpacing: "0.02em",
          }}
          title={loading ? "Loading versions…" : canRecheck ? "Check availability and open" : "Open the current version"}
        >
          <span>{loading ? "Loading…" : busy ? "Checking…" : "Open"}</span>
        </button>

        {/* Divider between main button and arrow */}
        <div style={{ width: 1, background: "rgba(255,255,255,0.25)" }} />

        {/* Arrow button — opens the version menu (subtly darker shade) */}
        <button
          onClick={handleArrowClick}
          disabled={loading || blocked}
          aria-label="Choose a version"
          className="flex items-center justify-center px-2.5 py-2 text-sm font-medium transition-all duration-200 disabled:opacity-50 hover:brightness-110"
          style={{
            background: blocked ? "#F3F3F2" : arrowColor,
            color: blocked ? "#8B8378" : BRAND.btnText,
            fontFamily: "Didact Gothic, sans-serif",
          }}
          title="Choose another version or create a new one"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {canRecheck && checkState === "unavailable" && (
        <div role="status" className="mt-1 text-xs">Editing is still unavailable. Try again shortly.</div>
      )}
      {open && !blocked && !loading && menuPos && createPortal(
        <div
          ref={menuRef}
          className="fixed rounded-md shadow-xl max-h-[360px] overflow-y-auto"
          style={{
            position: "fixed",
            top: menuPos.top,
            left: menuPos.left,
            width: menuPos.width,
            background: BRAND.bg,
            border: `1px solid ${BRAND.border}`,
            fontFamily: "Didact Gothic, sans-serif",
            zIndex: 9999,
          }}
        >
          {/* Existing versions — name only, no slot numbers */}
          {versionList.map((version) => {
            const isActive = version.id === activeVersionId;
            return (
              <button
                key={version.id}
                onClick={() => handleSelect(version)}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors duration-150 text-left"
                style={{
                  background: isActive ? BRAND.activeBg : "transparent",
                  color: isActive ? BRAND.green : BRAND.text,
                  fontWeight: isActive ? 600 : 400,
                }}
                title={version.version_name}
              >
                <span className="flex-shrink-0 w-4 flex justify-center">
                  {isActive && <Check className="w-3.5 h-3.5" style={{ color: BRAND.green }} />}
                </span>
                <span className="flex-1 truncate">
                  {truncateVersionName(version.version_name, 30)}
                </span>
              </button>
            );
          })}

          <VersionCollisionNotice collisions={collisions} className="m-2" />

          {/* Divider before create action (hidden for read-only shared projects) */}
          {!noCreate && <div style={{ borderTop: `1px solid ${BRAND.border}` }} />}

          {/* Max-versions message (shown inline when all 5 slots are full) */}
          {!noCreate && createError && (
            <div
              className="flex items-start gap-2 px-3 py-2 text-xs"
              style={{ color: BRAND.danger, background: BRAND.dangerBg }}
            >
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
              <span>{createError}</span>
            </div>
          )}

          {/* New Design Option (hidden for read-only shared projects) */}
          {!noCreate && (
          <button
            onClick={handleCreateNew}
            disabled={!VERSION_CREATION_ENABLED || creating || !canCreateVersion}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors duration-150 text-left disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              color: BRAND.green,
            }}
            title={
              !canCreateVersion
                ? "This project already contains the maximum of five design options."
                : "Duplicate the active version into a new design option"
            }
          >
            <Plus className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="flex-1">
              {creating ? "Creating…" : "New Design Option…"}
            </span>
            {!canCreateVersion && !creating && (
              <span className="text-xs italic flex-shrink-0" style={{ color: BRAND.subtext }}>
                Full
              </span>
            )}
          </button>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}