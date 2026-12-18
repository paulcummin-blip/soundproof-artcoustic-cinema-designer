// ProjectHydrationProvider.jsx
// --------------------------------
// The single project context for the app.
//
// It watches the active project id and loads that project's IDENTITY (name,
// client, active version) into the canonical hydration store, so the sidebar,
// Project Images and every global page describe the same project.
//
// It does NOT load design state: the Room Designer loader and the report
// authority hydrate the saved design state and report it into the same store
// via beginDesignHydration / completeDesignHydration / failDesignHydration.

import React, { useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { readProjectRecord, clearProjectRecordReads, getOwnedOpenSequence } from "@/components/state/projectReadCache";
import { useActiveProjectId } from "@/components/state/project-session";
import { useAuth } from "@/lib/AuthContext";
import { resetSharedListLoaded, resetGrantActive, setSharedReadContext, isSharedProject, setOwnerCanShare, isShareEnabledDealer } from "@/components/state/sharedProjectStore";
import { resetProjectEditingStatus } from "@/components/state/projectEditingStatusStore";
import { clearEditingControl } from "@/components/state/editingControlStore";
import { resetPilotRequests } from "@/components/state/pilotRequestCoordination";
import { buildReadFailureContext } from "@/components/state/projectReadFailureMeta";
import {
  beginProjectHydration,
  setProjectIdentity,
  failProjectHydration,
  markIdentityMissing,
  resetProjectHydration,
} from "@/components/state/projectHydrationStore";

export default function ProjectHydrationProvider({ children }) {
  const activeProjectId = useActiveProjectId();
  const { user } = useAuth();
  const location = useLocation();
  const ownedOpenSequence = getOwnedOpenSequence();
  const navigation = JSON.stringify([location.key, location.pathname, location.search]);

  // CHECK #2: Clear the shared-project context when the authenticated user
  // changes (account switch, sign-out, or re-login as a different identity).
  // This does not rely on a full page reload: the module-level sharedProjectStore
  // is explicitly reset so a previous recipient's shared summaries and cached
  // records can never bleed into a different user's session.
  const identity = user?.id ? JSON.stringify([user.id, user.account_id ?? null]) : null;
  const identityRef = React.useRef(identity);
  // Whether this seat may own a share (Full Access dealer seat), decided before children read it.
  setOwnerCanShare(isShareEnabledDealer(user));
  // Reset in the commit phase before a child starts a passive list-load effect.
  useLayoutEffect(() => {
    if (identity !== identityRef.current) {
      identityRef.current = identity;
      resetPilotRequests();
      resetSharedListLoaded();
      clearProjectRecordReads();
      resetProjectHydration();
      resetGrantActive();
      resetProjectEditingStatus();
      clearEditingControl();
    }
    setSharedReadContext(identity, navigation);
  }, [identity, navigation]);

  const isShared = !!activeProjectId && isSharedProject(activeProjectId);
  const sharedNavigation = isShared && !/^\/Projects\/?$/i.test(location.pathname) ? navigation : null;
  useEffect(() => {
    if (isShared && !sharedNavigation) return undefined;
    if (!activeProjectId) {
      resetProjectHydration();
      return undefined;
    }

    let cancelled = false;
    beginProjectHydration(activeProjectId);

    (async () => {
      try {
        const project = await readProjectRecord(activeProjectId);
        if (cancelled) return;
        if (!project) {
          markIdentityMissing(activeProjectId);
          return;
        }
        setProjectIdentity(activeProjectId, {
          name: project.name || null,
          clientName: project.client_name || null,
          projectReference: project.project_reference || null,
          // Dealer identity: the name stamped on the project at creation, and —
          // only when that is absent — the owning account, so a real dealer
          // account can still supply its name.
          dealerName: project.dealer_name || null,
          accountId: project.account_id || null,
          activeVersionId: project.active_version_id || null,
          documentWorkflow: project.document_workflow || 'legacy',
          // BRIEF-02: created before the room was measured. The design asks for the
          // dimensions first (ProjectGate) and never runs on a substituted room.
          roomDimensionsPending: project.room_dimensions_pending === true,
        });

        if (!project.dealer_name && project.account_id) {
          try {
            const accounts = await base44.entities.Account.filter({ id: project.account_id });
            if (cancelled) return;
            const account = Array.isArray(accounts) && accounts.length > 0 ? accounts[0] : null;
            if (account) {
              setProjectIdentity(activeProjectId, {
                accountName: account.name || null,
                accountType: account.account_type || null,
              });
            }
          } catch (accountError) {
            // The owning account is optional identity context: an account read
            // this user is not permitted to make must never fail the project
            // identity load. The stamped dealer name is still shown.
            console.warn("[ProjectHydrationProvider] Account identity unavailable:", accountError?.message);
          }
        }
      } catch (error) {
        if (cancelled) return;
        failProjectHydration(
          activeProjectId,
          error?.message || "Project could not be loaded",
          buildReadFailureContext(error, { operation: "project_identity" }),
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeProjectId, identity, isShared, sharedNavigation, ownedOpenSequence]);

  return children;
}