// src/components/versions/useProjectVersions.js
//
// React hook for managing ProjectVersion records.
// Provides loading, creating, switching, renaming, and deleting versions.
//
// Architecture:
//   Project.active_version_id is the single source of truth.
//   There is NO is_active flag on ProjectVersion.
//   design_state contains every field required to reconstruct a design version.

import { useState, useCallback, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { readProjectRecord, readProjectVersionRecord } from "@/components/state/projectReadCache";
import { isSharedProject } from "@/components/state/sharedProjectStore";
import {
  MAX_VERSION_SLOTS,
  VERSION_NAME_MAX_LENGTH,
  DEFAULT_V1_NAME,
  buildSlotGrid,
  findNextEmptySlot,
  resolveActiveAfterDeletion,
  sanitiseVersionName,
} from "@/lib/versionAuthority";
import { selectCanonicalVersions } from "@/lib/canonicalVersionSelection";
import { cloneSavedDesignVersion } from './cloneSavedDesignVersion';
import { neutraliseDesignStateForNewVersion } from "@/components/utils/subwooferNeutralTuning";

// Lazy-migrate a single project to V1 if it hasn't been migrated yet.
// Returns the active version ID.
async function ensureMigrated(projectId) {
  if (!projectId) return null;
  try {
    const res = await base44.functions.invoke("migrateProjectVersions", {
      project_id: projectId,
    });
    return res?.data?.version_id || null;
  } catch (err) {
    console.error("[useProjectVersions] Migration failed:", err);
    return null;
  }
}

export function useProjectVersions(projectId) {
  const [versions, setVersions] = useState([]);
  const [activeVersionId, setActiveVersionId] = useState(null);
  const [collisions, setCollisions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const mountedRef = useRef(true);
  // The project whose versions have been resolved at least once, and the
  // project the latest load request belongs to. "Loading" is reported only
  // while nothing is resolved yet; a later reload or a failed reload never
  // erases a version already known, so the identity cannot flip back to
  // "Loading…" or lose its active pointer.
  const settledProjectRef = useRef(null);
  const latestProjectRef = useRef(null);

  // Load all versions for a project + resolve the active one
  const loadVersions = useCallback(async (pid) => {
    latestProjectRef.current = pid || null;
    if (!pid) {
      setVersions([]);
      setActiveVersionId(null);
      setLoading(false);
      return;
    }

    const alreadyResolved = settledProjectRef.current === pid;
    if (!alreadyResolved) setLoading(true);
    setError(null);

    // A load for a project that is no longer the current one never writes.
    const stale = () => !mountedRef.current || latestProjectRef.current !== pid;

    try {
      if (isSharedProject(pid)) {
        const project = await readProjectRecord(pid);
        const version = project?.active_version_id
          ? await readProjectVersionRecord(project.active_version_id)
          : null;
        if (!version || version.id !== project.active_version_id || version.project_id !== pid) {
          throw new Error("The shared design version could not be loaded.");
        }
        if (!stale()) {
          setVersions([version]);
          setCollisions([]);
          setActiveVersionId(version.id);
          settledProjectRef.current = pid;
        }
        return;
      }

      // First, ensure the project is migrated (lazy V1 creation)
      await ensureMigrated(pid);

      // Load the project to get active_version_id
      const projects = await base44.entities.Project.filter({ id: pid });
      const project = projects?.[0];
      if (!project) {
        throw new Error("The project could not be found.");
      }

      // If still no active_version_id after migration, something went wrong
      if (!project.active_version_id) {
        console.warn("[useProjectVersions] No active_version_id after migration");
        throw new Error("The project has no active design version.");
      }

      // Load all versions for this project
      const versionRecords = await base44.entities.ProjectVersion.filter(
        { project_id: pid },
        "version_number"
      );

      if (stale()) return;

      // ONE canonical list: a duplicated version slot collapses to the record the
      // project's own active pointer names, or to the one carrying verified
      // evidence. A slot that cannot be resolved keeps both records and is
      // flagged rather than one being silently discarded.
      const canonical = selectCanonicalVersions({
        versions: versionRecords || [],
        activeVersionId: project.active_version_id || null,
      });

      setVersions(canonical.versions);
      setCollisions(canonical.collisions);
      setActiveVersionId(project.active_version_id);
      settledProjectRef.current = pid;
    } catch (err) {
      console.error("[useProjectVersions] Load failed:", err);
      // Versions already resolved for this project stay as they were; the
      // failure is reported through `error` rather than by emptying the list.
      if (!stale()) setError(err.message || "Failed to load versions");
    } finally {
      if (!stale()) setLoading(false);
    }
  }, []);

  // Load on mount / projectId change
  useEffect(() => {
    mountedRef.current = true;
    // Another project's versions are never shown for this one.
    if (settledProjectRef.current !== projectId) {
      settledProjectRef.current = null;
      setVersions((previous) => (previous.length ? [] : previous));
      setCollisions((previous) => (previous.length ? [] : previous));
      setActiveVersionId(null);
    }
    loadVersions(projectId);
    return () => {
      mountedRef.current = false;
    };
  }, [projectId, loadVersions]);

  // ─── Version operations ───────────────────────────────────────────────

  // Switch the active version. Updates Project.active_version_id.
  const switchVersion = useCallback(
    async (versionId) => {
      if (!projectId || !versionId) return;
      try {
        await base44.entities.Project.update(projectId, {
          active_version_id: versionId,
        });
        if (mountedRef.current) setActiveVersionId(versionId);
      } catch (err) {
        console.error("[useProjectVersions] Switch failed:", err);
        throw err;
      }
    },
    [projectId]
  );

  // Create a new version by cloning the active version's design_state.
  // slotNumber: 2–5 (the target slot)
  // name: custom version name (sanitised to 50 chars)
  const createVersion = useCallback(
    async (slotNumber, name, { sourceVersionId = activeVersionId, assertScope } = {}) => {
      if (!projectId) return null;
      const sanitisedName = sanitiseVersionName(name);
      const slot = Number(slotNumber);
      if (!Number.isFinite(slot) || slot < 1 || slot > MAX_VERSION_SLOTS) {
        throw new Error(`Invalid slot number: ${slotNumber}`);
      }

      try {
        const newVersion = await cloneSavedDesignVersion({
          client: base44, projectId, sourceVersionId, slot, name: sanitisedName, assertScope,
        });

        // Reload versions
        await loadVersions(projectId);
        return newVersion;
      } catch (err) {
        console.error("[useProjectVersions] Create version failed:", err);
        throw err;
      }
    },
    [projectId, versions, activeVersionId, loadVersions]
  );

  // Overwrite an existing version's design_state with the active version's.
  const overwriteVersion = useCallback(
    async (targetVersionId) => {
      if (!projectId || !targetVersionId) return;
      try {
        const sourceVersion = versions.find((v) => v.id === activeVersionId) || versions[0];
        if (!sourceVersion) throw new Error("No source version to clone from");

        await base44.entities.ProjectVersion.update(targetVersionId, {
          design_state: sourceVersion.design_state
            ? neutraliseDesignStateForNewVersion(JSON.parse(JSON.stringify(sourceVersion.design_state)))
            : {},
        });

        // Switch to the overwritten version
        await base44.entities.Project.update(projectId, {
          active_version_id: targetVersionId,
        });

        await loadVersions(projectId);
      } catch (err) {
        console.error("[useProjectVersions] Overwrite version failed:", err);
        throw err;
      }
    },
    [projectId, versions, activeVersionId, loadVersions]
  );

  // Rename a version (max 50 characters).
  const renameVersion = useCallback(
    async (versionId, newName) => {
      if (!versionId) return;
      const sanitised = sanitiseVersionName(newName);
      try {
        await base44.entities.ProjectVersion.update(versionId, {
          version_name: sanitised,
        });
        // Update local state without full reload
        if (mountedRef.current) {
          setVersions((prev) =>
            prev.map((v) => (v.id === versionId ? { ...v, version_name: sanitised } : v))
          );
        }
      } catch (err) {
        console.error("[useProjectVersions] Rename failed:", err);
        throw err;
      }
    },
    []
  );

  // Delete a version (V2–V5 only). V1 cannot be deleted.
  // If the active version is deleted, activation moves to the previous
  // occupied version, falling back to V1 if none exists.
  const deleteVersion = useCallback(
    async (versionId) => {
      if (!projectId || !versionId) return;
      const target = versions.find((v) => v.id === versionId);
      if (!target) return;
      if (Number(target.version_number) === 1) {
        throw new Error("V1 cannot be deleted");
      }

      try {
        // Delete the version
        await base44.entities.ProjectVersion.delete(versionId);

        // If this was the active version, resolve the new active
        if (target.id === activeVersionId) {
          const remaining = versions.filter((v) => v.id !== versionId);
          const next = resolveActiveAfterDeletion(remaining, Number(target.version_number));
          if (next) {
            await base44.entities.Project.update(projectId, {
              active_version_id: next.id,
            });
            if (mountedRef.current) setActiveVersionId(next.id);
          }
        }

        // Reload versions
        await loadVersions(projectId);
      } catch (err) {
        console.error("[useProjectVersions] Delete failed:", err);
        throw err;
      }
    },
    [projectId, versions, activeVersionId, loadVersions]
  );

  // ─── Derived data ─────────────────────────────────────────────────────

  const slotGrid = buildSlotGrid(versions);
  const activeVersion = versions.find((v) => v.id === activeVersionId) || null;
  const nextEmptySlot = findNextEmptySlot(versions);
  const canCreateVersion = nextEmptySlot !== null;

  return {
    versions,
    activeVersionId,
    activeVersion,
    collisions,
    slotGrid,
    nextEmptySlot,
    canCreateVersion,
    loading,
    error,
    // Operations
    loadVersions: () => loadVersions(projectId),
    switchVersion,
    createVersion,
    overwriteVersion,
    renameVersion,
    deleteVersion,
  };
}