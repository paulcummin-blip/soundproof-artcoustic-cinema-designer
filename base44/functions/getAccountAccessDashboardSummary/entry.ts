import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  isLiveDealerAccount,
  soundproofActivationState,
} from '../../shared/accountAccessStatus.js';

/**
 * getAccountAccessDashboardSummary
 *
 * Lightweight aggregated summary of dealer adoption and activity for the
 * Admin Dashboard "Account Access & Credits" card. Admin-only. Read-only: never
 * creates, updates, or deletes any account, membership, project, ledger or
 * audit record.
 *
 * Reporting period: a fixed rolling 30-day window. Opening Account Access,
 * visiting the Admin Dashboard or refreshing the application never resets these
 * figures. The previous last-visit-based window was replaced because it could
 * not monitor adoption.
 *
 * Returns compact counts computed from the same authoritative status logic as
 * the Account Access page, plus a Latest Activity list:
 *   liveDealerAccounts      — dealer accounts with BOTH indicators green
 *                            (Approved + Active, valid access term) — current
 *                            position, independent of the 30-day window
 *   newlyActivated          — accounts that became fully live (first_activated_at)
 *                            within the last 30 days
 *   newAccounts             — new dealer Account records created within 30 days
 *                            (registration, distinct from activation)
 *   newIncompleteActivations — accounts with activation activity within 30 days
 *                              that remain incomplete (not fully live)
 *   lostActiveAccess        — previously-live dealer accounts that lost access
 *                            (expiry or suspension) within 30 days
 *   newDealerProjects       — genuinely new projects by dealer accounts within
 *                            30 days (excludes internal, archived, and
 *                            disposable test projects; includes promotion/
 *                            credit-created projects)
 *   windowStart             — ISO timestamp marking the start of the 30-day window
 *   latestActivity          — five most recent qualifying activities, newest first
 */

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// AccountUserAudit actions that represent genuine activation or access-change
// activity. Used to detect newly-started (but incomplete) activations and
// lost-access events within the rolling 30-day reporting window.
const ACTIVATION_AUDIT_ACTIONS = [
  'SOUNDPROOF_ENABLE',
  'SOUNDPROOF_TERM_STARTED',
  'SOUNDPROOF_RENEWED',
  'ACCESS_CHANGED',
  'INVITATION_ACCEPTED',
  'INVITED',
  'PORTAL_ACTIVATION_REQUESTED',
];
const SUSPEND_AUDIT_ACTION = 'SOUNDPROOF_SUSPEND';

// Disposable test projects are excluded from the new-dealer-projects counter
// by name. Genuine dealer projects are not named "test"; pilot/share-test
// projects carry "test" in their name explicitly.
const TEST_PROJECT_NAME_RE = /\btest\b/i;

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const sessionUser = await base44.auth.me().catch((e: any) =>
      e?.status === 401 ? null : Promise.reject(e)
    );
    if (!sessionUser) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (sessionUser.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const nowMs = Date.now();
    const windowStartMs = nowMs - THIRTY_DAYS_MS;
    const windowStart = new Date(windowStartMs).toISOString();

    // Parallel service-role reads. Each is bounded; audits and projects are
    // filtered to records newer than the 30-day window start so the payload
    // stays small.
    const [accountsPage, membershipsPage, auditPage, projectsPage] =
      await Promise.all([
        base44.asServiceRole.entities.Account.filter(
          { account_type: 'dealer' },
          { sort: '-created_date', limit: 500 }
        ),
        base44.asServiceRole.entities.AccountMembership.filter(
          {},
          { sort: '-created_date', limit: 1000 }
        ),
        base44.asServiceRole.entities.AccountUserAudit.filter(
          {
            occurred_at: { $gt: windowStart },
            action: { $in: [...ACTIVATION_AUDIT_ACTIONS, SUSPEND_AUDIT_ACTION] },
          },
          { sort: '-occurred_at', limit: 500 }
        ),
        base44.asServiceRole.entities.Project.filter(
          { created_date: { $gt: windowStart } },
          { sort: '-created_date', limit: 500 }
        ),
      ]);

    const accounts = (accountsPage?.items || []).filter(
      (a: any) =>
        a?.account_type === 'dealer' &&
        a?.dealer_group !== 'INTERNAL'
    );
    const memberships = membershipsPage?.items || [];
    const audits = auditPage?.items || [];
    const recentProjects = projectsPage?.items || [];

    // Index memberships by account_id (same rule as the access page).
    const membersByAccount = new Map<string, any[]>();
    for (const m of memberships) {
      const aid = (m as any)?.account_id;
      if (!aid) continue;
      if (!membersByAccount.has(aid)) membersByAccount.set(aid, []);
      membersByAccount.get(aid)!.push(m);
    }

    const accountNameById = new Map<string, string>();
    for (const a of accounts) accountNameById.set((a as any).id, (a as any).name);

    // Account-ids with activation-related membership activity in the window
    // (new invitation sent, invitation accepted, or membership created).
    const membershipActivityAccounts = new Set<string>();
    for (const m of memberships) {
      const aid = (m as any)?.account_id;
      if (!aid) continue;
      const stamps = [(m as any)?.created_date, (m as any)?.invited_at, (m as any)?.accepted_at]
        .filter(Boolean)
        .map((v) => new Date(v).getTime());
      if (stamps.some((ms) => Number.isFinite(ms) && ms > windowStartMs)) {
        membershipActivityAccounts.add(aid);
      }
    }

    // Account-ids with activation/suspension audit activity in the window.
    const activationAuditAccounts = new Set<string>();
    const suspendAuditAccounts = new Set<string>();
    for (const a of audits) {
      const aid = (a as any)?.account_id;
      if (!aid) continue;
      const action = (a as any)?.action;
      if (ACTIVATION_AUDIT_ACTIONS.includes(action)) {
        activationAuditAccounts.add(aid);
      }
      if (action === SUSPEND_AUDIT_ACTION) {
        suspendAuditAccounts.add(aid);
      }
    }

    let liveDealerAccounts = 0;
    let newlyActivated = 0;
    let newAccounts = 0;
    let newIncompleteActivations = 0;
    let lostActiveAccess = 0;

    const latestActivity: any[] = [];

    for (const account of accounts) {
      const members = membersByAccount.get(account.id) || [];
      const live = isLiveDealerAccount(account, members, nowMs);

      if (live) {
        liveDealerAccounts += 1;
        // Newly activated: became fully live within the 30-day window.
        const activatedAt = (account as any)?.first_activated_at;
        if (activatedAt) {
          const ms = new Date(activatedAt).getTime();
          if (Number.isFinite(ms) && ms > windowStartMs) {
            newlyActivated += 1;
            latestActivity.push({
              dealer_name: account.name,
              activity_type: 'activation',
              project_name: null,
              date: activatedAt,
            });
          }
        }
      }

      // New dealer accounts created within the 30-day window (registration,
      // distinct from first activation).
      const createdAt = (account as any)?.created_date;
      if (createdAt) {
        const ms = new Date(createdAt).getTime();
        if (Number.isFinite(ms) && ms > windowStartMs) {
          newAccounts += 1;
          latestActivity.push({
            dealer_name: account.name,
            activity_type: 'registration',
            project_name: null,
            date: createdAt,
          });
        }
      }

      if (!live) {
        const activationLabel = soundproofActivationState(
          account,
          members,
          nowMs
        ).label;
        const firstActivatedAt = (account as any)?.first_activated_at
          ? new Date((account as any).first_activated_at).getTime()
          : null;
        const wasActivatedBefore = firstActivatedAt !== null;

        // New incomplete activations: started activation within the 30-day
        // window but not yet fully live. Detected via recent membership
        // activity or a recent activation audit.
        const startedSince =
          membershipActivityAccounts.has(account.id) ||
          activationAuditAccounts.has(account.id);
        if (startedSince) {
          newIncompleteActivations += 1;
          // Use the most recent in-window activity timestamp for the entry.
          let latestDate: string | null = null;
          for (const m of members) {
            for (const stamp of [m?.invited_at, m?.accepted_at, m?.created_date]) {
              if (stamp) {
                const ms = new Date(stamp).getTime();
                if (Number.isFinite(ms) && ms > windowStartMs &&
                    (!latestDate || ms > new Date(latestDate).getTime())) {
                  latestDate = stamp;
                }
              }
            }
          }
          for (const a of audits) {
            if (a?.account_id === account.id && a?.occurred_at) {
              const ms = new Date(a.occurred_at).getTime();
              if (Number.isFinite(ms) && ms > windowStartMs &&
                  (!latestDate || ms > new Date(latestDate).getTime())) {
                latestDate = a.occurred_at;
              }
            }
          }
          latestActivity.push({
            dealer_name: account.name,
            activity_type: 'incomplete',
            project_name: null,
            date: latestDate || createdAt || new Date().toISOString(),
          });
        }

        // Lost active access: was previously live and is no longer live, due
        // to expiry or suspension within the 30-day window.
        if (wasActivatedBefore) {
          const expiry = (account as any)?.soundproof_access_expires_at;
          let expiredSince = false;
          if (expiry) {
            const expMs = new Date(expiry).getTime();
            if (
              Number.isFinite(expMs) &&
              expMs < nowMs &&
              expMs > windowStartMs
            ) {
              expiredSince = true;
            }
          }
          const suspendedSince = suspendAuditAccounts.has(account.id);
          if (
            (activationLabel === 'Expired' && expiredSince) ||
            (activationLabel === 'Suspended' && suspendedSince)
          ) {
            lostActiveAccess += 1;
          }
        }
      }
    }

    // New dealer projects: genuinely new projects (created_date) by dealer
    // accounts within the 30-day window. Excludes:
    //   - INTERNAL commercial tier (admin/internal projects)
    //   - Projects not owned by a dealer account
    //   - Archived (disposable) projects
    //   - Projects whose name contains "test" (disposable test projects)
    // Includes projects created via promotion or credits — genuine dealer
    // activity regardless of the commercial mechanism.
    const dealerAccountIds = new Set(accounts.map((a: any) => a.id));
    let newDealerProjects = 0;
    for (const project of recentProjects) {
      const tier = (project as any)?.commercial_tier;
      if (tier === 'INTERNAL') continue;
      const aid = (project as any)?.account_id;
      if (!aid || !dealerAccountIds.has(aid)) continue;
      const lifecycle = (project as any)?.lifecycle_status;
      if (lifecycle === 'Archived') continue;
      const projectName = (project as any)?.name || '';
      if (TEST_PROJECT_NAME_RE.test(projectName)) continue;
      newDealerProjects += 1;
      latestActivity.push({
        dealer_name: accountNameById.get(aid) || null,
        activity_type: 'new_project',
        project_name: projectName,
        date: (project as any)?.created_date || new Date().toISOString(),
      });
    }

    // Sort latest activity by date descending and take the five most recent.
    latestActivity.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    const topActivity = latestActivity.slice(0, 5);

    return Response.json(
      {
        liveDealerAccounts,
        newlyActivated,
        newAccounts,
        newIncompleteActivations,
        lostActiveAccess,
        newDealerProjects,
        windowStart,
        latestActivity: topActivity,
      },
      { headers: { 'cache-control': 'no-store' } }
    );
  } catch (error) {
    return Response.json(
      { error: error?.message || 'Failed to load account access summary.' },
      { status: 500 }
    );
  }
}