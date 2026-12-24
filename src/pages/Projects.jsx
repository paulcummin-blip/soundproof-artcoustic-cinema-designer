// pages/Projects.js — Stable, JS-only version (no external UI deps)
import React, { useMemo, useRef, useState, useEffect, useSyncExternalStore } from "react";
import { SegmentBoundary } from "@/components/dev/SegmentBoundary";
import { useProjectActions } from "@/components/state/project-session";
import { base44 } from "@/api/base44Client";
import { mergeProjectAndVersion } from "@/lib/versionAuthority";
import NewProjectDialog, { dolbyConfigs, splOptions } from "@/components/projects/NewProjectDialog";
import ManageStatusesDialog from "@/components/projects/ManageStatusesDialog";
import { useProjectStatuses } from "@/components/projects/useProjectStatuses";
import { normalizeStatusId, getStatusColor } from "@/components/projects/statusDefaults";
import { useProjectsSortPreference } from "@/components/projects/useProjectsSortPreference";
import { useProjectVersionsBatched } from "@/components/versions/useProjectVersionsBatched";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { isStrictMasterAdmin } from "@/lib/accountAccess";
import { useProfessionalCapacity } from "@/lib/commercial/useProfessionalCapacity";
import { useEffectivePromotion } from "@/lib/commercial/useEffectivePromotion";
import { getAgeDays, formatAge, isAgeReviewDue } from "@/components/utils/projectAge";
import AgeReviewDialog from "@/components/projects/AgeReviewDialog";
import ProjectCardPrototype from "@/components/projects/ProjectCardPrototype";
import AccountStatusStrip from "@/components/projects/AccountStatusStrip";
import {
  buildProjectEditPayload,
  refreshProjectIdentityAfterEdit,
} from "@/components/projects/projectEditSync";
import SharedListUnavailableNotice from "@/components/projects/SharedListUnavailableNotice";
import useSharedListState from "@/components/projects/useSharedListState";
import {
  loadSharedSummaries,
  getSharedListState,
  setSharedViewVersion,
  isPilotRecipient,
  isPilotOwner,
  isPilotOwnerProject,
  pilotProjectIdsForOwner,
  subscribeGrantActive,
  getGrantActiveVersion,
  isGrantActive,
  setGrantActiveProject,
} from "@/components/state/sharedProjectStore";
import { useProjectEditingStatus, getProjectEditingHolder, observeUnsharedOwnerStatus } from "@/components/state/projectEditingStatusStore";
import { invokePilotRequest } from "@/components/state/pilotRequestCoordination";
import { newCorrelationId } from "@/components/state/correlationId";

import { waitForDepartingEditingRelease } from "@/components/roomdesigner/useEditingControl";

// Build lookup maps from the shared label arrays
const dolbyLabelMap = Object.fromEntries(dolbyConfigs.map(c => [c.value, c.label]));
// For SPL, pick the last matching label (Recommended over Minimum for same dB value)
const splLabelMap = {};
splOptions.forEach(o => { splLabelMap[o.value] = o.label; });

// ---- Brand tokens ----
const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  bg: "#FFFFFF",
  card: "#FBFAF8",

  green: "#2F8B57",      // Live
  amber: "#B37A2B",      // Prospective
  red: "#B23A3A",        // Lost
  blue: "#2C5AA0",       // Completed

  btn: "#1B1A1A",
  btnText: "#FFFFFF",
  btnGhost: "#FFFFFF",
};

// ---- Status helpers ----
// Legacy fallback colours/alpha for the default statuses (used before the
// dynamic ProjectStatus definitions have loaded).
const STATUS_COLORS = {
  live: "#3F5A4A",
  prospective: "#625143",
  lost: "#6B3218",
  completed: "#BEB6AC",
};

const STATUS_ALPHA = {
  live: 0.22,
  prospective: 0.16,
  lost: 0.18,
  completed: 0.14,
};

// Sentinel for the Master-Admin account filter selecting admin-owned projects
// (those with no account_id). Distinct from null so "filter to admin-owned" is
// not confused with "no filter".
const ADMIN_OWNED = "__admin_owned__";

// Sentinel for the "Shared with Artcoustic" status filter — a sharing-condition
// filter, not a commercial project status. Distinct from real status IDs so it
// never collides with a user-defined status.
const SHARED_WITH_ARTCOUSTIC = "__shared_with_artcoustic__";

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getStatusStyle(status, statuses) {
  const key = normalizeStatusId(status);
  let color;
  if (statuses && statuses.length) {
    const def = statuses.find((s) => s.status_id === key);
    color = def?.color || STATUS_COLORS[key] || "#DCDBD6";
  } else {
    color = STATUS_COLORS[key] || "#DCDBD6";
  }
  const alpha = STATUS_ALPHA[key] || 0.10;
  const tint = hexToRgba(color, alpha);
  return { color, tint };
}

function matchesStatus(p, filter) {
  if (!filter || filter === "All Statuses") return true;
  return normalizeStatusId(p.status) === normalizeStatusId(filter);
}

function safeContains(hay, needle) {
  return (hay || "").toLowerCase().includes((needle || "").toLowerCase());
}

function safeJson(v) {
  try {
    if (v == null) return null;
    if (typeof v === "object") return v; // already parsed
    if (typeof v === "string") {
      const s = v.trim();
      if (!s || s === "[object Object]" || s.startsWith("[object ")) return null;
      return JSON.parse(s);
    }
    return null;
  } catch (_e) { return null; }
}

// Small helper to reuse input/select styling
function fieldStyle() {
  return {
    width: "100%",
    marginTop: 6,
    padding: "10px 12px",
    borderRadius: 10,
    border: `1px solid ${BRAND.border}`,
    background: BRAND.card,
    fontSize: 14,
    color: BRAND.text,
    outline: "none",
  };
}

// ---- Component ----
export default function ProjectsPage() {
  const projectActions = useProjectActions();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  // The account-owner banner filter is a Master-Admin-only usability control.
  // Ordinary admins and dealers see the static banner and no filter behaviour.
  const isMasterAdmin = isStrictMasterAdmin(user);
  const { available: professionalCapacity, status: capacityStatus, loading: capacityLoading, refresh: refreshCapacity } = useProfessionalCapacity(true);
  const showCapacityIndicator = capacityStatus === 'OK';
  // Opt-in admin-only illustration for reviewing the dealer header. Display only:
  // never changes capacity, promotions, access, timers, or project creation.
  const illustrativeHeader = isAdmin && capacityStatus === 'ADMIN'
    && new URLSearchParams(window.location.search).get('headerPreview') === '1';
  const { isEffective: promotionEffective, headline: promoHeadline, message: promoMessage, endsAt: promoEndsAt, loading: promoLoading, refresh: refreshPromotion } = useEffectivePromotion(true);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Page-level version management — single batched query for ALL projects.
  // Replaces the per-card useProjectVersions() N+1 pattern.
  const {
    versionsByProject,
    collisionsByProject,
    loading: versionsLoading,
    loadAllVersions,
    switchVersion,
    createVersion,
  } = useProjectVersionsBatched();

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Statuses");
  const [sortKey, setSortKey] = useState("recent");
  const [dealerFilter, setDealerFilter] = useState("all");
  const [manageOpen, setManageOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  // SHARE-01 project-source filter: "all" = owned + shared, "my" = owned only,
  // "shared" = shared only. Only pilot participants see the Shared with Me tab.
  const [sourceFilter, setSourceFilter] = useState("all");
  const pilotParticipant = isPilotRecipient(user);
  const sharedListState = useSharedListState(pilotParticipant);
  const { projects: sharedProjects } = sharedListState;
  const [sharedRetrying, setSharedRetrying] = useState(false);
  const sharedListUnavailable = pilotParticipant && sharedListState.status === "unavailable";
  const retrySharedList = () => {
    setSharedRetrying(true);
    const { epoch } = getSharedListState();
    waitForDepartingEditingRelease().then(() => {
      if (getSharedListState().epoch === epoch) return loadSharedSummaries();
    }).finally(() => setSharedRetrying(false));
  };
  const pilotOwner = isPilotOwner(user);
  // The pilot owner's active sharing grant, shared with ShareControl via the
  // sharedProjectStore. Drives the "Shared with Artcoustic" status filter.
  const grantVersion = useSyncExternalStore(subscribeGrantActive, getGrantActiveVersion, getGrantActiveVersion);
  // SHARE-02C: who is currently editing each pilot project this user can see.
  const editingStatusIds = [
    ...pilotProjectIdsForOwner(user).filter((id) => isGrantActive(id)),
    ...projects.filter((p) => isPilotOwnerProject(user, p.id, p.account_id) && (isGrantActive(p.id) || getProjectEditingHolder(p.id))).map((p) => p.id),
    ...(sharedListState.checking ? [] : sharedProjects || []).map((s) => s.id).filter(Boolean),
  ];
  const editingStatusScope = user?.id ? JSON.stringify([user.id, user.account_id ?? null]) : null;
  useProjectEditingStatus([...new Set(editingStatusIds)], editingStatusScope, waitForDepartingEditingRelease,
    !sharedListState.checking && sharedListState.status === "ok" ? sharedListState : null);
  // Master-Admin-only account filter. Null = show all accounts. A non-null
  // value is either a real account_id, or the ADMIN_OWNED sentinel for
  // admin-owned projects (no account_id), so the two states are distinct.
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [ageReviewProject, setAgeReviewProject] = useState(null);
  const ageReviewShownThisSession = useRef(false);

  // Per-user sort preference (persisted to the signed-in user's profile)
  const { savedSort, loaded: sortPrefLoaded, persistSort } = useProjectsSortPreference();
  const appliedSavedSort = useRef(false);
  useEffect(() => {
    if (!appliedSavedSort.current && sortPrefLoaded) {
      setSortKey(savedSort);
      appliedSavedSort.current = true;
    }
  }, [savedSort, sortPrefLoaded]);

  // Configurable project status definitions (account-scoped)
  const {
    statuses, activeStatuses, archivedStatuses,
    loading: statusesLoading,
    reload: reloadStatuses,
    addStatus, renameStatus, recolorStatus, reorderStatuses, deleteStatus,
  } = useProjectStatuses();

  // New Project dialog state (canonical NewProjectDialog)
  const [newProjectDialogOpen, setNewProjectDialogOpen] = useState(false);

  // Edit project dialog state (inline, for existing projects only)
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState({
    name: "",
    client: "",
    status: "prospective",
  });
  // Snapshot of the draft when the legacy inline edit dialog opened, used to
  // submit only intentionally changed identity fields.
  const [originalDraft, setOriginalDraft] = useState({
    name: "",
    client: "",
    status: "prospective",
  });

  // If not null, dialog is editing an existing project
  const [editingProject, setEditingProject] = useState(null);

  // Banner after create
  const [created, setCreated] = useState(null);
  const [createError, setCreateError] = useState(null);

  // Hold-to-delete state
  const holdTimers = useRef({});
  const [holdProgress, setHoldProgress] = useState({});

  // Load projects from backend on mount
  useEffect(() => {
    let mounted = true;
    
    async function loadProjects() {
      try {
        setLoading(true);
        setLoadError(null);
        // Account-scoped query — explicit tenant scoping replaces the old
        // filter(p => p.account_id) workaround. RLS enforces this server-side
        // too, but we scope explicitly for correctness and clarity.
        const userAccountId = user?.access_context?.account?.id;
        const projectList = isAdmin
          ? await base44.entities.Project.list('-created_date', 200)
          : await base44.entities.Project.filter({ account_id: userAccountId }, '-created_date', 200);

        if (mounted) {
          // ── Version-aware merge (batched) ───────────────────────────────
          // The page owns ALL version loading. We batch-migrate unmigrated
          // projects, then batch-load ALL versions for ALL projects in a
          // single grouped query (ceil(N/50) requests, not N×3).
          // No per-card version fetching occurs.
          let versionMap = {};
          let updatedProjectList = projectList || [];
          try {
            const result = await loadAllVersions(projectList || []);
            if (!mounted) return;
            versionMap = result.versionMap || {};
            // Use updated projects (with new active_version_ids from migration)
            updatedProjectList = result.updatedProjects || projectList || [];
          } catch (verErr) {
            console.warn('[Projects] Batch version load failed, using project-only:', verErr);
          }

          // Build a lookup of active version by project ID for the merge
          const activeVersionByProject = {};
          for (const [pid, vlist] of Object.entries(versionMap)) {
            for (const v of vlist) {
              if (v.id === (updatedProjectList.find((p) => p.id === pid)?.active_version_id)) {
                activeVersionByProject[pid] = v;
              }
            }
          }

          // Dealer identity: the name stamped on the project, resolved against
          // its owning account when no name is stamped. Account reads are
          // permission-scoped — a dealer sees only its own account, and a read
          // failure simply leaves the dealer name unresolved.
          // Resolve only the distinct account_ids referenced by the projects
          // currently displayed. The account directory now exceeds the old
          // 200-record list cap, so a fixed-size list excluded older accounts
          // and surfaced "Account unknown" for projects whose owner sat beyond
          // that page. A targeted $in query scales with the number of distinct
          // owners on the page, not the size of the directory.
          // Resolve only the distinct account_ids referenced by the projects
          // currently displayed. The account directory now exceeds the old
          // 200-record list cap, so a fixed-size list excluded older accounts
          // and surfaced "Account unknown" for projects whose owner sat beyond
          // that page. A targeted get per distinct owner scales with the number
          // of owners on the page, not the size of the directory. (The SDK does
          // not allow $in on the id field, so each id is resolved individually.)
          let accountById = {};
          try {
            const distinctAccountIds = Array.from(new Set(
              (updatedProjectList || [])
                .map((p) => p.account_id)
                .filter((id) => id && String(id).trim())
            ));
            await Promise.all(
              distinctAccountIds.map(async (id) => {
                try {
                  const account = await base44.entities.Account.get(id);
                  if (account) accountById[id] = account;
                } catch (err) {
                  // A single missing/inaccessible account leaves its banner on
                  // the existing "Account unknown" fallback without breaking
                  // the rest of the page.
                  console.warn('[Projects] Account resolve failed for', id, err?.message);
                }
              })
            );
          } catch (accountErr) {
            console.warn('[Projects] Account identity lookup failed:', accountErr);
          }

          // Creator attribution (admin view only): resolve the distinct
          // created_by_id values on the displayed projects to the individual
          // user's full name. Per-distinct-creator reads (not per-card) keep
          // this scalable. Only admins see the account-owner banner, so the
          // lookup is gated on isAdmin to avoid dealer-side User reads. A
          // missing or unresolved creator leaves createdByName null, which the
          // banner treats as "no verified creator" (account name shown alone).
          let creatorById = {};
          if (isAdmin) {
            try {
              const distinctCreatorIds = Array.from(new Set(
                (updatedProjectList || [])
                  .map((p) => p.created_by_id)
                  .filter((id) => id && String(id).trim())
              ));
              await Promise.all(
                distinctCreatorIds.map(async (id) => {
                  try {
                    const u = await base44.entities.User.get(id);
                    if (u) creatorById[id] = u;
                  } catch (err) {
                    // An unresolved creator is not an error — the banner
                    // simply omits the "Created by" line for that project.
                  }
                })
              );
            } catch (creatorErr) {
              console.warn('[Projects] Creator lookup failed:', creatorErr);
            }
          }

          const mapped = updatedProjectList.map((rawP) => {
            try {
              // Merge with active version's design_state so the summary
              // reflects the current version, not stale legacy fields.
              const version = activeVersionByProject[rawP.id] || null;
              const p = version
                ? mergeProjectAndVersion(rawP, version)
                : rawP;

              return {
                id: p.id,
                name: p.name || "Untitled Project",
                client: p.client_name || "",
                project_reference: p.project_reference || "",
                dealer_name: rawP.dealer_name || null,
                account_id: rawP.account_id || null,
                account: accountById[rawP.account_id] || null,
                createdByName: creatorById[rawP.created_by_id]?.full_name || rawP.created_by_name || null,
                status: normalizeStatusId(p.project_status || "Prospective"),
                active_version_id: rawP.active_version_id || null,
                roomLength: p.room_length || null,
                roomWidth: p.room_width || null,
                roomHeight: p.room_height || null,
                measurement_unit: rawP.measurement_unit || null,
                dolby_config: p.dolby_config || null,
                subwooferInstances: safeJson(p.subwooferInstances),
                front_subs_cfg: safeJson(p.front_subs_cfg),
                rear_subs_cfg: safeJson(p.rear_subs_cfg),
                amplifier_power: p.amplifier_power ?? null,
                notes: p.notes || "",
                createdAt: Number.isFinite(new Date(p.created_date).getTime())
                  ? new Date(p.created_date).getTime()
                  : Date.now(),
                lifecycleStatus: p.lifecycle_status || "Draft",
                // Read from the stored Project record, never the version-merged copy:
                // mergeProjectAndVersion does not carry this field, so reading `p`
                // always yielded null and re-triggered the age review on every load.
                lastAgeReviewedAt: rawP.last_age_reviewed_at || null,
                documentWorkflow: rawP.document_workflow || 'legacy',
                spl_config: (() => { return safeJson(p.spl_config) || {}; })(),
                p12_mode: (() => { const c = safeJson(p.spl_config) || {}; return c.p12_mode || null; })(),
                p12_level: (() => { const c = safeJson(p.spl_config) || {}; return c.p12_level ?? null; })(),
                target_spl: (() => { const c = safeJson(p.spl_config) || {}; return p.target_spl ?? c.target_spl ?? null; })(),
                lcrModel: (() => {
                  try {
                    const obj = safeJson(p.selected_speakers_by_role);
                    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
                    return (obj.L && obj.L.model) || (obj.FL && obj.FL.model) || null;
                  } catch (_e) { return null; }
                })(),
                surroundModel: null,
                heightModel: null,
                subModel: null,
                subCount: null,
                screenSizeInches: p.screen_size || null,
                seats: (() => {
                  try {
                    const arr = safeJson(p.seating_positions);
                    return Array.isArray(arr) ? arr.length : null;
                  } catch (_e) { return null; }
                })(),
              };
            } catch (mapErr) {
              console.warn('[Projects] Failed to map project:', rawP?.id, mapErr);
              return {
                id: rawP.id,
                name: rawP.name || "Untitled Project",
                client: rawP.client_name || "",
                project_reference: rawP.project_reference || "",
                dealer_name: rawP.dealer_name || null,
                account_id: rawP.account_id || null,
                account: accountById[rawP.account_id] || null,
                createdByName: creatorById[rawP.created_by_id]?.full_name || rawP.created_by_name || null,
                status: normalizeStatusId(rawP.project_status || "Prospective"),
                createdAt: Date.now(),
              };
            }
          });

          setProjects(mapped);
          setLoading(false);
        }
      } catch (err) {
        console.error('[Projects] Failed to load projects:', err);
        if (mounted) {
          setLoadError(err?.message || "Failed to load projects");
          setLoading(false);
        }
      }
    }
    
    loadProjects();

    return () => {
      mounted = false;
    };
  }, [loadAllVersions]);

  // Ask the server once for the sharing state of each project the dealer owns, so
  // every card's Share control and the "Shared with Artcoustic" filter have the
  // authoritative per-project grant state. ShareControl updates it when the owner
  // shares or stops sharing. Requests go through the shared rate-limit coordinator.
  useEffect(() => {
    if (!pilotOwner) return;
    let active = true;
    const ownerProjectIds = [...new Set([
      ...pilotProjectIdsForOwner(user),
      ...projects.filter((p) => isPilotOwnerProject(user, p.id, p.account_id)).map((p) => p.id),
    ])];
    ownerProjectIds.forEach(pid => {
      invokePilotRequest(base44, { action: "status", project_id: pid, correlation_id: newCorrelationId() }, { isCurrent: () => active })
        .then((res) => {
          if (!active) return;
          setGrantActiveProject(pid, res?.data?.active === true);
          observeUnsharedOwnerStatus(pid, res?.data);
        })
        .catch(() => { if (active) setGrantActiveProject(pid, false); });
    });
    return () => { active = false; };
  }, [pilotOwner, user?.id, projects.length]);

  // Map shared project summaries to the same card shape as owned projects.
  const sharedMapped = useMemo(() => {
    if (!pilotParticipant) return [];
    return (sharedProjects || []).map((s) => ({
      id: s.id,
      name: s.name || "Untitled Project",
      client: s.client_name || "",
      project_reference: s.project_reference || "",
      dealer_name: null,
      account_id: null,
      account: null,
      createdByName: null,
      status: s.project_status ? normalizeStatusId(s.project_status) : null,
      statusLabel: s.project_status_label,
      statusColor: s.project_status_color,
      active_version_id: s.active_version_id || null,
      roomLength: s.room_length || null,
      roomWidth: s.room_width || null,
      roomHeight: s.room_height || null,
      dolby_config: s.dolby_config || null,
      subwooferInstances: safeJson(s.subwooferInstances),
      front_subs_cfg: safeJson(s.front_subs_cfg),
      rear_subs_cfg: safeJson(s.rear_subs_cfg),
      amplifier_power: null,
      notes: "",
      createdAt: Number.isFinite(new Date(s.created_date).getTime())
        ? new Date(s.created_date).getTime()
        : Date.now(),
      lifecycleStatus: s.lifecycle_status || "Draft",
      lastAgeReviewedAt: null,
      documentWorkflow: "legacy",
      spl_config: safeJson(s.spl_config) || {},
      p12_mode: safeJson(s.spl_config)?.p12_mode ?? null,
      p12_level: safeJson(s.spl_config)?.p12_level ?? null,
      target_spl: s.target_spl ?? safeJson(s.spl_config)?.target_spl ?? null,
      lcrModel: null,
      surroundModel: null,
      heightModel: null,
      subModel: null,
      subCount: null,
      screenSizeInches: s.screen_size || null,
      seats: Array.isArray(safeJson(s.seating_positions)) ? safeJson(s.seating_positions).length : null,
      isSharedRecipient: true,
      originatingAccountName: s.originating_account || null,
      versionNumber: s.version_number,
      versionName: s.version_name,
      sharedVersionList: Array.isArray(s.versions) ? s.versions : null,
    }));
  }, [sharedProjects, pilotParticipant]);

  // Derived list — merges owned and shared projects based on the
  // source filter (all / my / shared).
  const list = useMemo(() => {
    let owned = projects.slice();

    // filter — archived projects are excluded from the active list
    // unless the user explicitly toggles "Show Archived"
    owned = owned.filter((p) => {
      const isArchived = p.lifecycleStatus === "Archived";
      return showArchived ? isArchived : !isArchived;
    });

    // Master-Admin-only account filter — uses the account ID, never the
    // displayed name. ADMIN_OWNED matches projects with no account_id.
    if (selectedAccountId) {
      owned = owned.filter((p) =>
        selectedAccountId === ADMIN_OWNED
          ? !p.account_id
          : p.account_id === selectedAccountId
      );
    }

    // Merge owned and shared based on the source filter.
    let items;
    if (sourceFilter === "shared") {
      items = sharedMapped.slice();
    } else if (sourceFilter === "my") {
      items = owned;
    } else {
      // "all" — owned first, then shared (deduplicated by id)
      const ownedIds = new Set(owned.map((p) => p.id));
      items = [...owned, ...sharedMapped.filter((s) => !ownedIds.has(s.id))];
    }

    // filter by status — "Shared with Artcoustic" is a sharing-condition
    // filter, not a commercial status. It shows only the owner's projects
    // with an active sharing grant, regardless of their commercial status.
    if (statusFilter === SHARED_WITH_ARTCOUSTIC) {
      items = owned.filter((p) => isGrantActive(p.id) && isPilotOwnerProject(user, p.id, p.account_id));
    } else {
      items = items.filter((p) => matchesStatus(p, statusFilter));
    }

    // SHARE-06 dealer filter — verified pilot recipient only; shared items only.
    if (isPilotRecipient(user) && dealerFilter !== "all") {
      items = items.filter((p) => p.isSharedRecipient && p.originatingAccountName === dealerFilter);
    }

    // search — project name only (case-insensitive, partial, trimmed).
    // SHARE-06: the verified pilot recipient also matches client, reference and dealer.
    const term = (q || "").trim();
    if (term) {
      items = isPilotRecipient(user)
        ? items.filter((p) => [p.name, p.client, p.project_reference, p.originatingAccountName]
            .some((v) => safeContains(v, term)))
        : items.filter((p) => safeContains(p.name, term));
    }

    // sort
    if (sortKey === "dealer_az" || sortKey === "dealer_za") {
      const dir = sortKey === "dealer_az" ? 1 : -1;
      items.sort((a, b) => dir * (a.originatingAccountName || "").localeCompare(b.originatingAccountName || "")
        || (a.name || "").localeCompare(b.name || ""));
    } else if (sortKey === "client") {
      items.sort((a, b) => (a.client || "").localeCompare(b.client || ""));
    } else if (sortKey === "project_az") {
      items.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (sortKey === "project_za") {
      items.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
    } else {
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }

    return items;
  }, [projects, sharedMapped, q, statusFilter, sortKey, selectedAccountId, sourceFilter, showArchived, grantVersion, dealerFilter, user?.id]);

  // SHARE-06: dealer options come only from projects actually shared with the recipient.
  const dealerOptions = useMemo(
    () => [...new Set(sharedMapped.map((s) => s.originatingAccountName).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [sharedMapped],
  );

  // Count projects per status_id (for archive-in-use warnings)
  const statusUsageCounts = useMemo(() => {
    const m = {};
    projects.forEach((p) => {
      const id = normalizeStatusId(p.status);
      m[id] = (m[id] || 0) + 1;
    });
    return m;
  }, [projects]);

  // ---- Age review (200-day) ----
  useEffect(() => {
    if (loading || ageReviewProject || ageReviewShownThisSession.current) return;
    const due = projects.find((p) => {
      if (p.lifecycleStatus === "Archived") return false;
      const ageDays = getAgeDays(p.createdAt);
      return isAgeReviewDue(ageDays, p.lastAgeReviewedAt, p.createdAt);
    });
    if (due) {
      setAgeReviewProject(due);
      ageReviewShownThisSession.current = true;
    }
  }, [loading, projects, ageReviewProject]);

  async function handleAgeKeepLive() {
    if (!ageReviewProject) return;
    const nowIso = new Date().toISOString();
    try {
      await base44.entities.Project.update(ageReviewProject.id, {
        last_age_reviewed_at: nowIso,
      });
      setProjects((arr) =>
        arr.map((p) =>
          p.id === ageReviewProject.id
            ? { ...p, lastAgeReviewedAt: nowIso }
            : p
        )
      );
    } catch (err) {
      console.error("[Projects] Failed to stamp age review:", err);
    }
    setAgeReviewProject(null);
  }

  async function handleAgeArchive() {
    if (!ageReviewProject) return;
    try {
      await base44.entities.Project.update(ageReviewProject.id, {
        lifecycle_status: "Archived",
      });
      setProjects((arr) =>
        arr.map((p) =>
          p.id === ageReviewProject.id
            ? { ...p, lifecycleStatus: "Archived" }
            : p
        )
      );
    } catch (err) {
      console.error("[Projects] Failed to archive project:", err);
    }
    setAgeReviewProject(null);
  }

  // ---- Archive / Unarchive (manual lifecycle organisation) ----
  const [archiveConfirm, setArchiveConfirm] = useState(null);

  async function handleArchive(projectId) {
    try {
      await base44.entities.Project.update(projectId, {
        lifecycle_status: "Archived",
      });
      setProjects((arr) =>
        arr.map((p) =>
          p.id === projectId ? { ...p, lifecycleStatus: "Archived" } : p
        )
      );
    } catch (err) {
      console.error("[Projects] Failed to archive project:", err);
      alert("Failed to archive project. Please try again.");
    }
    setArchiveConfirm(null);
  }

  async function handleUnarchive(projectId) {
    try {
      await base44.entities.Project.update(projectId, {
        lifecycle_status: "Draft",
      });
      setProjects((arr) =>
        arr.map((p) =>
          p.id === projectId ? { ...p, lifecycleStatus: "Draft" } : p
        )
      );
    } catch (err) {
      console.error("[Projects] Failed to unarchive project:", err);
      alert("Failed to unarchive project. Please try again.");
    }
  }

  // ---- UI bits ----
  function openDialog() {
    // New project — use canonical NewProjectDialog
    setNewProjectDialogOpen(true);
  }

  // Master-Admin-only: toggle the account filter from a project card's account
  // banner. Clicking the banner of the already-filtered account clears it.
  function handleToggleAccountFilter(project) {
    const ownerKey =
      project?.account_id && String(project.account_id).trim()
        ? project.account_id
        : ADMIN_OWNED;
    setSelectedAccountId((cur) => (cur === ownerKey ? null : ownerKey));
  }

  function handleNewProjectCreated(newProject) {
    const p = {
      id: newProject.id,
      name: newProject.name || "Untitled Project",
      client: newProject.client_name || "",
      project_reference: newProject.project_reference || "",
      dealer_name: newProject.dealer_name || null,
      status: normalizeStatusId(newProject.project_status || "Prospective"),
      active_version_id: newProject.active_version_id || null,
      roomLength: newProject.room_length || null,
      roomWidth: newProject.room_width || null,
      roomHeight: newProject.room_height || null,
      measurement_unit: newProject.measurement_unit || null,
      dolby_config: newProject.dolby_config || null,
      target_spl: newProject.target_spl ?? null,
      amplifier_power: newProject.amplifier_power ?? null,
      notes: newProject.notes || "",
      createdAt: new Date(newProject.created_date).getTime(),
      lifecycleStatus: newProject.lifecycle_status || "Draft",
      lastAgeReviewedAt: newProject.last_age_reviewed_at || null,
      documentWorkflow: newProject.document_workflow || 'legacy',
      lcrModel: null, surroundModel: null, heightModel: null,
      subModel: null, subCount: null, screenSizeInches: null, seats: null,
    };
    setProjects((arr) => [p, ...arr]);
    setCreated(p);
    window.setTimeout(() => setCreated(null), 4000);
    refreshCapacity && refreshCapacity();
    refreshPromotion && refreshPromotion();
  }

  function handleProjectUpdated(updated) {
    // The canonical NewProjectDialog already refreshed the hydration store via
    // refreshProjectIdentityAfterEdit before calling this callback. Here we
    // only update the local Projects-card state to match the confirmed record.
    setProjects((arr) =>
      arr.map((p) =>
        p.id === updated.id
          ? {
              ...p,
              name: updated.name || p.name,
              client: updated.client_name || "",
              project_reference: updated.project_reference ?? p.project_reference,
              dealer_name: updated.dealer_name ?? p.dealer_name,
              status: normalizeStatusId(updated.project_status || p.status),
              roomLength: updated.room_length ?? p.roomLength,
              roomWidth: updated.room_width ?? p.roomWidth,
              roomHeight: updated.room_height ?? p.roomHeight,
              dolby_config: updated.dolby_config ?? p.dolby_config,
              target_spl: updated.target_spl ?? p.target_spl,
              amplifier_power: updated.amplifier_power ?? p.amplifier_power,
              notes: updated.notes ?? p.notes,
            }
          : p
      )
    );
    setEditingProject(null);
    setNewProjectDialogOpen(false);
  }

  function handleEditProject(p) {
    // Every design version of the project, so Edit Project can show each version's Design Context.
    const known = p.isSharedRecipient ? p.sharedVersionList : versionsByProject[p.id];
    const versionList = (known || []).map((v) => ({ id: v.id, version_number: v.version_number, version_name: v.version_name }));
    setEditingProject({ ...p, versionList });
    setNewProjectDialogOpen(true);
  }

  // Capture the original identity values when the legacy inline edit dialog
  // opens, so saveProject can submit only the fields the user changed.
  function openLegacyEditDialog(p) {
    const populated = {
      name: p?.name || "",
      client: p?.client || "",
      status: normalizeStatusId(p?.status || "prospective"),
    };
    setDraft(populated);
    setOriginalDraft(populated);
    setEditingProject(p);
    setCreateError(null);
    setDialogOpen(true);
  }

  function toNumberOrNull(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  async function saveProject() {
    const name = draft.name.trim();
    const client = draft.client.trim();
    const status = draft.status;

    if (!name) {
      setCreateError("Please enter a project name.");
      return;
    }

    try {
      setCreateError(null);

      if (!editingProject) {
        setDialogOpen(false);
        openDialog();
      } else {
        // UPDATE EXISTING PROJECT — submit only the identity fields the user
        // intentionally changed (name, client_name, project_status). Room
        // dimensions and other engineering-summary fields are never sent from
        // this dialog, so they can never overwrite current values.
        const legacyForm = {
          name: draft.name.trim(),
          client_name: draft.client.trim(),
          project_status: draft.status,
        };
        const { payload, hasChanges } = buildProjectEditPayload(
          { name: originalDraft.name, client_name: originalDraft.client, project_status: originalDraft.status },
          legacyForm,
        );
        if (!hasChanges) {
          setDialogOpen(false);
          setEditingProject(null);
          return;
        }
        const updated = await base44.entities.Project.update(
          editingProject.id,
          payload
        );

        // Refresh cached/project-identity surfaces so the Projects card, Active
        // Project sidebar and System Designer header agree immediately.
        refreshProjectIdentityAfterEdit(editingProject.id, updated);

        setProjects((arr) =>
          arr.map((p) =>
            p.id === editingProject.id
              ? {
                  ...p,
                  name: updated.name,
                  client: updated.client_name || "",
                  status: normalizeStatusId(updated.project_status || status),
                  project_reference: updated.project_reference ?? p.project_reference,
                }
              : p
          )
        );

        setDialogOpen(false);
        setEditingProject(null);
      }
    } catch (err) {
      console.error("[Projects] Failed to save project:", err);
      setCreateError(err?.message || "Failed to save project. Please try again.");
    }
  }

  function startHoldDelete(id) {
    if (holdTimers.current[id]) return;
    const DURATION = 1500;
    const startedAt = Date.now();

    function tick() {
      const elapsed = Date.now() - startedAt;
      const pct = Math.min(1, elapsed / DURATION);
      setHoldProgress((m) => ({ ...m, [id]: pct }));
      if (pct >= 1) {
        clear();
        if (window.confirm("Delete this project? This cannot be undone.")) {
          deleteProject(id);
        } else {
          setHoldProgress((m) => ({ ...m, [id]: 0 }));
        }
        return;
      }
      holdTimers.current[id].t = window.setTimeout(tick, 16);
    }

    function clear() {
      const rec = holdTimers.current[id];
      if (rec && rec.t) window.clearTimeout(rec.t);
      delete holdTimers.current[id];
    }

    holdTimers.current[id] = { t: window.setTimeout(tick, 16), startedAt };
  }

  async function deleteProject(id) {
    try {
      await base44.entities.Project.delete(id);
      setProjects((arr) => arr.filter((p) => p.id !== id));
    } catch (err) {
      console.error('[Projects] Failed to delete project:', err);
      alert("Failed to delete project. Please try again.");
    }
  }

  // Delete *all* untitled projects from the backend, not just the ones in state
  async function bulkDeleteUntitled() {
    const isUntitledName = (rawName) => {
      const name = (rawName || "").trim();
      return (
        name === "" ||
        name === "Untitled Room" ||
        name === "Untitled Project" ||
        name === "Untitled"
      );
    };

    if (!window.confirm(
      "This will permanently delete ALL projects named 'Untitled Room', 'Untitled Project', 'Untitled' or with a blank name from the cloud.\n\nAre you sure you want to continue?"
    )) {
      return;
    }

    let totalDeleted = 0;

    try {
      // We'll keep asking the backend for batches until there are no untitled projects left.
      // Safety cap: max 50 loops so we can't get stuck.
      for (let pass = 0; pass < 50; pass++) {
        // Fetch a fresh batch each time so we see older rows once newer ones are gone
        const batch = await base44.entities.Project.list("-created_date", 200);
        if (!batch || batch.length === 0) break;

        const untitledBatch = batch.filter((p) => isUntitledName(p.name));
        if (untitledBatch.length === 0) {
          // No more untitled projects in this batch – we're done
          break;
        }

        // Delete this batch
        for (const p of untitledBatch) {
          try {
            await base44.entities.Project.delete(p.id);
            totalDeleted += 1;
          } catch (err) {
            console.error("[Projects] Failed to delete untitled project", p.id, err);
          }
        }

        // If the backend has more than 200 untitled projects, the next loop
        // will fetch the next "page" and keep going.
      }

      // Also prune any untitled ones from local state
      setProjects((arr) =>
        arr.filter((p) => !isUntitledName(p.name))
      );
      setHoldProgress({});

      window.alert(`Deleted ${totalDeleted} untitled project(s). If you still see any after a refresh, they are newly created ones.`);
    } catch (err) {
      console.error("[Projects] Bulk delete (all untitled) failed:", err);
      window.alert("Bulk delete failed. Check console for details.");
    }
  }

  function cancelHoldDelete(id) {
    const rec = holdTimers.current[id];
    if (rec && rec.t) window.clearTimeout(rec.t);
    delete holdTimers.current[id];
    setHoldProgress((m) => ({ ...m, [id]: 0 }));
  }

  // ---- Sub components ----
  function StatusPill({ value }) {
    const { color: c } = getStatusStyle(value);
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "6px 14px",
          borderRadius: 999,
          border: `1px solid ${BRAND.border}`,
          background: BRAND.card,
          fontSize: 14,
          fontWeight: 600,
          color: c,
        }}
        aria-label={`Status: ${value}`}
      >
        <span
          style={{
            width: 12,
            height: 12,
            borderRadius: 12,
            background: c,
          }}
          aria-hidden
        />
        {value}
      </span>
    );
  }

  // ---- Render ----
  return (
    <div
      style={{
        padding: "36px 24px 24px",
        background: BRAND.bg,
        minHeight: "100vh",
        color: BRAND.text,
      }}
      data-testid="projects-safe-boot"
    >
      {/* Projects-only visual preview. Illustrations never feed entitlement logic. */}
      <div data-testid="projects-header" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 28, color: BRAND.text }}>Projects</h1>
          {isMasterAdmin && location.hostname==="preview-sandbox--6a1166c68ddc81e5ea2cdf6b.base44.app" && <ImageParity/>}
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <button
              type="button"
              onClick={openDialog}
              style={{
                padding: "13px 20px",
                borderRadius: 10,
                border: `1px solid ${BRAND.border}`,
                background: BRAND.btn,
                color: BRAND.btnText,
                cursor: "pointer",
                fontSize: 18,
                whiteSpace: "nowrap",
              }}
            >
              + New Project
            </button>
          </div>
        </div>
        <AccountStatusStrip
          pageKey="projects"
          showCapacityIndicator={showCapacityIndicator}
          illustrativeHeader={illustrativeHeader}
          professionalCapacity={professionalCapacity}
          capacityLoading={capacityLoading}
          promotionEffective={promotionEffective}
          promoLoading={promoLoading}
          promoMessage={promoMessage}
          promoEndsAt={promoEndsAt}
        />

        {/* SHARE-01 project-source filter tabs */}
        {pilotParticipant && (
          <div style={{ display: "flex", gap: 0, marginTop: 14, borderBottom: `1px solid ${BRAND.border}` }}>
            {[
              { key: "all", label: "All Projects" },
              { key: "my", label: "My Projects" },
              { key: "shared", label: "Shared with Me" },
            ].map((tab) => {
              const isActiveTab = sourceFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSourceFilter(tab.key)}
                  style={{
                    padding: "8px 16px",
                    border: "none",
                    borderBottom: isActiveTab ? `2px solid ${BRAND.btn}` : "2px solid transparent",
                    background: "transparent",
                    color: isActiveTab ? BRAND.btn : BRAND.subtext,
                    fontSize: 14,
                    fontWeight: isActiveTab ? 600 : 500,
                    cursor: "pointer",
                    fontFamily: "'Didact Gothic', 'Century Gothic', sans-serif",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
        <input
          placeholder={pilotParticipant && isPilotRecipient(user) ? "Search project, client or dealer..." : "Search project name…"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{
            flex: 1,
            padding: "12px 14px",
            borderRadius: 10,
            border: `1px solid ${BRAND.border}`,
            background: BRAND.card,
            fontSize: 14,
            color: BRAND.text,
          }}
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: "12px 14px",
            borderRadius: 10,
            border: `1px solid ${BRAND.border}`,
            background: BRAND.card,
            fontSize: 14,
            color: BRAND.text,
            minWidth: 180,
          }}
        >
          <option value="All Statuses">All Statuses</option>
          {pilotOwner && (
            <option value={SHARED_WITH_ARTCOUSTIC}>Shared with Artcoustic</option>
          )}
          {activeStatuses.map((s) => (
            <option key={s.status_id} value={s.status_id}>
              {s.label}
            </option>
          ))}
          {archivedStatuses.length > 0 && (
            <optgroup label="Archived">
              {archivedStatuses.map((s) => (
                <option key={s.status_id} value={s.status_id}>
                  {s.label}
                </option>
              ))}
            </optgroup>
          )}
        </select>

        {isPilotRecipient(user) && (
          <select
            value={dealerFilter}
            onChange={(e) => setDealerFilter(e.target.value)}
            aria-label="Filter by dealer"
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              border: `1px solid ${BRAND.border}`,
              background: BRAND.card,
              fontSize: 14,
              color: BRAND.text,
              minWidth: 160,
            }}
          >
            <option value="all">All dealers</option>
            {dealerOptions.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => setManageOpen(true)}
          style={{
            padding: "12px 14px",
            borderRadius: 10,
            border: `1px solid ${BRAND.border}`,
            background: BRAND.card,
            color: BRAND.text,
            fontSize: 14,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
          title="Configure project statuses"
        >
          Manage Statuses
        </button>

        <select
          value={sortKey}
          onChange={(e) => {
            const v = e.target.value;
            setSortKey(v);
            persistSort(v);
          }}
          style={{
            padding: "12px 14px",
            borderRadius: 10,
            border: `1px solid ${BRAND.border}`,
            background: BRAND.card,
            fontSize: 14,
            color: BRAND.text,
            minWidth: 180,
          }}
        >
          <option value="recent">Recently Added</option>
          <option value="client">Client A–Z</option>
          <option value="project_az">Project A–Z</option>
          <option value="project_za">Project Z–A</option>
          {isPilotRecipient(user) && <option value="dealer_az">Dealer A–Z</option>}
          {isPilotRecipient(user) && <option value="dealer_za">Dealer Z–A</option>}
        </select>

        <button
          type="button"
          onClick={() => setShowArchived((v) => !v)}
          style={{
            padding: "12px 14px",
            borderRadius: 10,
            border: `1px solid ${BRAND.border}`,
            background: showArchived ? BRAND.btn : BRAND.card,
            color: showArchived ? BRAND.btnText : BRAND.text,
            fontSize: 14,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
          title="Toggle archived projects"
        >
          {showArchived ? "Show Active" : "Show Archived"}
        </button>
      </div>

      {/* Created banner */}
      {created && (
        <div
          style={{
            marginBottom: 12,
            padding: 10,
            border: `1px solid ${BRAND.border}`,
            background: BRAND.card,
            borderRadius: 10,
            fontSize: 13,
            color: BRAND.subtext,
          }}
        >
          <strong style={{ color: BRAND.text }}>{created.name}</strong> created.
          <button
            type="button"
            onClick={() => {
              const id = created.id;
              if (projectActions && typeof projectActions.setActiveProjectId === "function") {
                projectActions.setActiveProjectId(id);
              }
              window.location.href = `/RoomDesigner?project=${encodeURIComponent(id)}`;
            }}
            style={{
              marginLeft: 8,
              padding: "6px 10px",
              borderRadius: 8,
              border: `1px solid ${BRAND.border}`,
              background: BRAND.btn,
              color: BRAND.btnText,
              cursor: "pointer",
              fontSize: 12,
            }}
          >
            Open
          </button>
        </div>
      )}

      {sharedListUnavailable && !loading && !loadError && sourceFilter !== "my" && (
        <SharedListUnavailableNotice
          stale={sharedListState.stale}
          onRetry={retrySharedList}
          retrying={sharedRetrying || sharedListState.checking}
          style={{ marginTop: 16 }}
        />
      )}

      {/* Grid or empty */}
      {loading || (sourceFilter === "shared" && sharedListState.status === "idle") ? (
        <div
          style={{
            marginTop: 16,
            padding: 24,
            textAlign: "center",
            border: `1px dashed ${BRAND.border}`,
            borderRadius: 12,
            background: BRAND.card,
            color: BRAND.subtext,
            fontSize: 16,
          }}
        >
          Loading
        </div>
      ) : loadError ? (
        <div
          style={{
            marginTop: 16,
            padding: 24,
            textAlign: "center",
            border: `1px dashed ${BRAND.border}`,
            borderRadius: 12,
            background: BRAND.card,
            color: BRAND.red,
            fontSize: 16,
          }}
        >
          {loadError}
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: "10px 16px",
                borderRadius: 10,
                border: `1px solid ${BRAND.border}`,
                background: BRAND.btn,
                color: BRAND.btnText,
                cursor: "pointer",
                fontSize: 14,
              }}
            >
              Retry
            </button>
          </div>
        </div>
      ) : list.length === 0 && sharedListUnavailable && sourceFilter !== "my" ? null : list.length === 0 ? (
        <div
          style={{
            marginTop: 16,
            padding: 24,
            textAlign: "center",
            border: `1px dashed ${BRAND.border}`,
            borderRadius: 12,
            background: BRAND.card,
            color: BRAND.subtext,
            fontSize: 16,
          }}
        >
          {sourceFilter === "shared"
            ? (sharedListState.status === "denied"
                ? "Shared projects are unavailable for this account."
                : "No projects have been shared with you.")
            : sourceFilter === "my" && pilotParticipant
              ? "You have no projects of your own yet. Create one to begin."
              : "No projects yet. Create one to begin."}
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              onClick={openDialog}
              style={{
                padding: "10px 16px",
                borderRadius: 10,
                border: `1px solid ${BRAND.border}`,
                background: BRAND.btn,
                color: BRAND.btnText,
                cursor: "pointer",
                fontSize: 14,
              }}
            >
              + New Project
            </button>
          </div>
        </div>
      ) : (
        <SegmentBoundary name="ProjectsGrid">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
              columnGap: 16,
              rowGap: 0,
              marginTop: 16,
            }}
          >
            {list.map((p) => {
              const isShared = !!p.isSharedRecipient;
              const ownerKey =
                p.account_id && String(p.account_id).trim()
                  ? p.account_id
                  : ADMIN_OWNED;
              // For shared projects, provide a single-item version list so the
              // OpenVersionDropdown shows the active version. Version switching
              // and creation are disabled (read-only).
              // SHARE-02K: every design version of a shared project is available.
              const sharedVersions = isShared && p.active_version_id
                ? (p.sharedVersionList?.length
                    ? p.sharedVersionList
                    : [{ id: p.active_version_id, version_number: p.versionNumber, version_name: p.versionName }])
                : null;
              // The Share control is shown only on the pilot owner's own pilot project card.
              const canShare = !isShared && isPilotOwnerProject(user, p.id, p.account_id);
              return (
              <ProjectCardPrototype
                key={p.id}
                p={p}
                isAdmin={isAdmin}
                onEdit={handleEditProject}
                onArchive={() => setArchiveConfirm(p)}
                onUnarchive={() => handleUnarchive(p.id)}
                statuses={statuses}
                activeStatuses={activeStatuses}
                dolbyLabelMap={dolbyLabelMap}
                projectActions={projectActions}
                startHoldDelete={startHoldDelete}
                cancelHoldDelete={cancelHoldDelete}
                holdProgress={holdProgress}
                setProjects={setProjects}
                versions={isShared ? sharedVersions : versionsByProject[p.id]}
                collisions={isShared ? [] : collisionsByProject[p.id]}
                activeVersionId={p.active_version_id}
                onSwitchVersion={isShared ? (pid, vid) => setSharedViewVersion(pid, vid) : switchVersion}
                onCreateVersion={isShared ? null : createVersion}
                versionsLoading={isShared ? false : versionsLoading}
                accountInteractive={isMasterAdmin}
                accountSelected={isMasterAdmin && selectedAccountId === ownerKey}
                onToggleAccountFilter={
                  isMasterAdmin ? () => handleToggleAccountFilter(p) : null
                }
                createdByName={p.createdByName}
                isSharedRecipient={isShared}
                viewerIsPilotRecipient={isPilotRecipient(user)}
                originatingAccountName={p.originatingAccountName}
                canShare={canShare}
                editingHolder={isShared || canShare ? getProjectEditingHolder(p.id) : null}
              />
              );
            })}
          </div>
        </SegmentBoundary>
      )}

      {/* Canonical New / Edit Project Dialog */}
      <NewProjectDialog
        open={newProjectDialogOpen}
        onOpenChange={(val) => {
          setNewProjectDialogOpen(val);
          if (!val) setEditingProject(null);
        }}
        onProjectCreated={handleNewProjectCreated}
        editProject={editingProject}
        onProjectUpdated={handleProjectUpdated}
        onMeasurementUnitChanged={(projectId, unit) =>
          setProjects((arr) => arr.map((p) => (p.id === projectId ? { ...p, measurement_unit: unit } : p)))
        }
      />

      {/* Manage Project Statuses */}
      <ManageStatusesDialog
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        statuses={statuses}
        activeStatuses={activeStatuses}
        onAdd={addStatus}
        onRename={renameStatus}
        onRecolor={recolorStatus}
        onReorder={reorderStatuses}
        onDelete={deleteStatus}
        statusUsageCounts={statusUsageCounts}
      />

      {/* Edit Project Modal (existing projects only) */}
      {dialogOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              width: "min(560px, 92vw)",
              background: BRAND.card,
              border: `1px solid ${BRAND.border}`,
              borderRadius: 12,
              padding: 16,
              color: BRAND.text,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 8,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 18 }}>
                Edit Project
              </h2>
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                style={{
                  border: `1px solid ${BRAND.border}`,
                  background: BRAND.card,
                  color: BRAND.text,
                  borderRadius: 8,
                  padding: "6px 10px",
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              <label style={{ fontSize: 12, color: BRAND.subtext }}>
                Project Name
                <input
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  style={fieldStyle()}
                  placeholder="e.g. Cinema One"
                />
              </label>

              <label style={{ fontSize: 12, color: BRAND.subtext }}>
                Client Name
                <input
                  value={draft.client}
                  onChange={(e) => setDraft((d) => ({ ...d, client: e.target.value }))}
                  style={fieldStyle()}
                  placeholder="e.g. Smith"
                />
              </label>

              <label style={{ fontSize: 12, color: BRAND.subtext }}>
                Status
                <select
                  value={draft.status}
                  onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}
                  style={fieldStyle()}
                >
                  {activeStatuses.map((s) => (
                    <option key={s.status_id} value={s.status_id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              {createError && (
                <div style={{ marginTop: 8, padding: 8, background: "#fee", border: "1px solid #fcc", borderRadius: 6, fontSize: 13, color: BRAND.red }}>
                  {createError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setDialogOpen(false)}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: `1px solid ${BRAND.border}`,
                    background: BRAND.card,
                    color: BRAND.text,
                    cursor: "pointer",
                    fontSize: 14,
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveProject}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: `1px solid ${BRAND.border}`,
                    background: BRAND.btn,
                    color: BRAND.btnText,
                    cursor: "pointer",
                    fontSize: 14,
                  }}
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <AgeReviewDialog
        open={!!ageReviewProject}
        projectName={ageReviewProject?.name}
        ageDays={ageReviewProject ? getAgeDays(ageReviewProject.createdAt) : null}
        brand={BRAND}
        onKeepLive={handleAgeKeepLive}
        onArchive={handleAgeArchive}
        onCancel={() => setAgeReviewProject(null)}
      />

      {/* Archive confirmation — lightweight, non-destructive styling */}
      {archiveConfirm && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              width: "min(440px, 92vw)",
              background: BRAND.card,
              border: `1px solid ${BRAND.border}`,
              borderRadius: 12,
              padding: 24,
              color: BRAND.text,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 18, marginBottom: 12 }}>
              Archive this project?
            </h2>
            <p style={{ fontSize: 14, color: BRAND.subtext, lineHeight: 1.5, margin: "0 0 20px" }}>
              It will be removed from your main Projects list but all project data will be retained.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                onClick={() => setArchiveConfirm(null)}
                style={{
                  padding: "10px 16px",
                  borderRadius: 10,
                  border: `1px solid ${BRAND.border}`,
                  background: BRAND.card,
                  color: BRAND.text,
                  cursor: "pointer",
                  fontSize: 14,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleArchive(archiveConfirm.id)}
                style={{
                  padding: "10px 16px",
                  borderRadius: 10,
                  border: `1px solid ${BRAND.border}`,
                  background: BRAND.btn,
                  color: BRAND.btnText,
                  cursor: "pointer",
                  fontSize: 14,
                  fontWeight: 500,
                }}
              >
                Archive Project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
const sourceImages=[{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/e98ee3099050b8739cd97bf301ac5c0d_Evolve2-1.png","file_name":"Evolve 2-1.png","name":"Evolve 2-1","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/5e8477f3a4db3949ee4229e45fcdd98b_Evolve3-1.png","file_name":"Evolve 3-1.png","name":"Evolve 3-1","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/66dd8052673d2bf237815290fab3b29a_Evolve4-2.png","file_name":"Evolve 4-2.png","name":"Evolve 4-2","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/8b35718189d520dd795f5f11630692bd_Evolve6-3.png","file_name":"Evolve 6-3.png","name":"Evolve 6-3","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/cce30842ad31e4f453f2afc0ab65c7f4_Evolve8-4.png","file_name":"Evolve 8-4.png","name":"Evolve 8-4","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/0e2ad8ca1b0c3d8f7a314d100eda26f0_Architect4-2mkII.png","file_name":"Architect 4-2 mkII.png","name":"Architect 4-2 mkII","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/4cdf8121a0fda015e65d23350edfc5a7_SpitfireCloud.png","file_name":"Spitfire Cloud.png","name":"Spitfire Cloud","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/42b42bc24186cba3b7fe7757d4297554_MikroCi.png","file_name":"Mikro Ci.png","name":"Mikro Ci","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/73676ed1849df70b9b6557787c7dbe79_Architect2-1.png","file_name":"Architect 2-1.png","name":"Architect 2-1","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/759e66f755883a2299909db98acd1ba2_C-1.png","file_name":"C-1.png","name":"C-1","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/0d2e44cecc1e0c95e7511e27db618fb4_C4-1.png","file_name":"C 4-1.png","name":"C 4-1","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/35ed06647a2a44f355ba9176b0e151c4_MultiSoundbar.png","file_name":"Multi Soundbar.png","name":"Multi Soundbar","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/ada7dd8af0d9c139f741ef9099b500c0_HSPLSoundbar.png","file_name":"HSPL Soundbar.png","name":"HSPL Soundbar","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/d5f9dad6349712b87a0495e392e0bdcd_SUB2-12.png","file_name":"SUB2-12.png","name":"SUB2-12","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/050238bc86d74ed9477ccc7b105a748c_SUB4-12.png","file_name":"SUB 4-12.png","name":"SUB 4-12","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/787cc21179933e17e7c390f21d2a9d0c_SpitfireQ4-2.png","file_name":"Spitfire Q 4-2.png","name":"Spitfire Q 4-2","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/5b8bb92a6928eb03941541d927b8c880_SpitfireQ6-3.png","file_name":"Spitfire Q 6-3.png","name":"Spitfire Q 6-3","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/57f891401eca68ef468aaee7df3cdc9e_SpitfireQ4-5.png","file_name":"Spitfire Q 4-5.png","name":"Spitfire Q 4-5","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/2786d9dcfa8a0061a4338f9ffc0fc0bd_SpitfireQ8-5.png","file_name":"Spitfire Q 8-5.png","name":"Spitfire Q 8-5","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/ec81574fa1e617048631e53a3ff1553e_SUB3-12.png","file_name":"SUB 3-12.png","name":"SUB 3-12","category":"product","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/5505344650c7a56651ea8fb7028176f4_Symmetricalcharcoalhometheatrewall.png","file_name":"Symmetrical charcoal home theatre wall.png","name":"Spitfire Q6-3 with SUB4-12","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/29716490902ca98f9d8b74219e7a69fe_Artcoustic_28.jpeg","file_name":"Artcoustic_28.jpeg","name":"Artcoustic Evolve 2-1","category":"lifestyle","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/6ff56efa28a72167945ce172ed109643_Artcoustic_19.jpeg","file_name":"Artcoustic_19.jpeg","name":"Artcoustic Evolve 1-1","category":"lifestyle","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/df858d9b8cc2aad3d5e3e31a24102e14_shutterstock_1568960818_1.jpeg","file_name":"shutterstock_1568960818_1.jpeg","name":"Multi Soundbar","category":"media_room","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/25533757a8c064593a3570c0c76b2617_ArtcousticShowroomUK3.jpeg","file_name":"Artcoustic Showroom UK 3.jpeg","name":"Artcoustic UK Showroom","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/e694d76f8f361d7d8d10f450ad83c981_ArtcousticShowroomUK7.jpeg","file_name":"Artcoustic Showroom UK 7.jpeg","name":"Artcoustic UK Showroom","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/01d46a834bb140b7c6f3ce09e346c7f0_ArtcousticShowroomUK23.jpeg","file_name":"Artcoustic Showroom UK 23.jpeg","name":"Artcoustic UK Showroom","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/38d1d97984447dbab56481aacad9dcc5_ArtcousticShowroomUK24.jpeg","file_name":"Artcoustic Showroom UK 24.jpeg","name":"Artcoustic UK Showroom","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/6b27161fad8149cd1b52b9d048b3287f_ArtcousticShowroomUK25.jpeg","file_name":"Artcoustic Showroom UK 25.jpeg","name":"Artcoustic UK Showroom","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/94ecaea7692bbcfe51fa8e566cbd6889_ArtcousticShowroomUK31.jpeg","file_name":"Artcoustic Showroom UK 3 (1).jpeg","name":"Artcoustic UK Showroom","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/5d21bdc5245ef00e6206ff7501058eb1_moodboard1.jpeg","file_name":"moodboard (1).jpeg","name":"moodboard","category":"lifestyle","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/c36e865a7076bd62457847b40aafbe98_9EB7986E-EDFC-47EF-BF30-1FA44FB61934.jpeg","file_name":"9EB7986E-EDFC-47EF-BF30-1FA44FB61934.jpeg","name":"Artcoustic UK Showroom","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/532c6a530db8eec3b267b3aad7f3d156_ARTCOUSTIC_SPITFIRE_Q_8-5_CINEMA_RIGHT.jpeg","file_name":"ARTCOUSTIC_SPITFIRE_Q_8-5_CINEMA_RIGHT.jpeg","name":"ARTCOUSTC SPITFIRE Q8-5 and SUB4-12","category":"cinema","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/9c07fabed9cec38a15eec4e3a19cd2a8_C4-1productimage.jpeg","file_name":"C4-1 product image.jpeg","name":"C4-1 product image","category":"media_room","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/b53970174ad8168a00d0355c685d4c33_10022TVLGMulti.jpeg","file_name":"100\" TV LG & Multi.jpeg","name":"100\" TV LG & Multi","category":"media_room","product_model":null},{"file_url":"https://base44.app/api/apps/6a1166c68ddc81e5ea2cdf6b/files/mp/public/6a1166c68ddc81e5ea2cdf6b/689d7bf6f612e00458b11278e1c4e720_10022TVwithMultiSoundbar.jpeg","file_name":"100\" TV with Multi Soundbar.jpeg","name":"100\" TV with Multi Soundbar","category":"media_room","product_model":null}];
function ImageParity(){
 const [report,setReport]=useState(''),[busy,lock]=useState(false), latch=useRef(false);
 async function run(write){
  if(latch.current || location.hostname!=='preview-sandbox--6a1166c68ddc81e5ea2cdf6b.base44.app')return;
  latch.current=true;lock(true);
  const read=()=>base44.entities.ArtcousticImage.list('-created_date',500);
  const validate=rows=>{if(!Array.isArray(rows)||rows.length<5||rows.length>36||new Set(rows.map(x=>x.file_url)).size!==rows.length||!rows.some(x=>x.id==='6b2c6dac3629e02b9abacbf7')||rows.some(x=>["6b2170e641ac9a10ecf1c915","6b2170e457009140a3d2308a","6b2170e2c04a5d0fb9810314","6b2170de0ffdc618a27bef31","6b2170dcdb45363afb8814dd","6b2170d97e341f7325facb10","6b2170d7f58e97ea55d3d9b7","6b2170d4d596af5409cbc8bf","6b2170d251ae62c358ff8f17","6b2170ce7bd035e5809d95f4","6b2170ccdb369d802e4bccbb","6b2170ca789f51ba2d724bbb","6b2170c7319dacae33f577d3","6b2170c53d1316e0ebf73526","6b2170c232ea1d618acbccf9","6b2170c05763141890cc9536","6b2170bdc24c211d2e145bc0","6b2170bb4a92d779a92c5c1b","6b2170b89f39046996857483","6b2170b51f7a36d62ca5010c","6b1f245cc1e53a6a46ea469a","6b1c64f01d74b955fe5f2a68","6b1c64ecc2699114bed091a9","6b1c64c35c5860893245da08","6b1c6442c0b967a832c7ff33","6b1c643cf398cf5859fdbdcd","6b1c64337e176eb1ce05421d","6b1c642c7a014f0083d323b5","6b1c6424f19af5707d9a6255","6b1c641d81d80af6dd3875b4","6b1c63f34475ec2fd4b5392c","6b1c63ace8c2d058643ac0b0","6b1c63a76eb05275530b05e2","6b1c638d8de5094a4ab49fcd","6b1c638ab426c5c809ec8fb5","6b1c63886093464bb0e68845"].includes(x.id)||x.archived||!sourceImages.some(s=>s.file_url===x.file_url&&s.name===x.name)))throw Error('Data check stopped')};
  try{
   const rows=await read();validate(rows);
   if(write){
     for(const item of [...sourceImages.slice(0,5),...sourceImages.slice(5).reverse()]){
      const old=rows.find(x=>x.file_url===item.file_url);
      if(old?.category===item.category)continue;
      const payload=old?{action:'update',id:old.id,category:item.category}:{action:'create',...item};
      const response=await base44.functions.invoke('manageArtcousticImagery',payload);
      if(!response.data?.ok)throw Error('Check response');
      const result=await read();validate(result);
      if(!result.some(x=>x.file_url===item.file_url&&x.category===item.category))throw Error('Readback stopped');
      setReport('Verified Preview rows '+result.length+' after '+item.name);
     }
   }
   const end=await read();validate(end);
   let ok=0;
   for(let i=0;i<end.length;i+=4)await Promise.all(end.slice(i,i+4).map(x=>new Promise(resolve=>{const im=new Image(); im.onload=()=>{if(im.naturalWidth)ok++;resolve()};im.onerror=()=>resolve();im.src=x.file_url;})));
   setReport('Checked Preview images '+end.length+' decoded '+ok+' match '+end.filter(x=>sourceImages.some(y=>y.file_url===x.file_url&&y.category===x.category&&y.name===x.name)).length+' '+['product','cinema','media_room','lifestyle'].map(c=>c+' '+end.filter(x=>x.category===c).length).join(' '));
  }catch(e){setReport('Catalogue paused '+e.message.slice(0,80))}finally{lock(false);latch.current=false}
 }
 return <div><button disabled={busy} onClick={()=>run(false)}>Verify Preview images</button> <button disabled={busy} onClick={()=>run(true)}>Restore Preview library</button><p>{report}</p></div>
}
