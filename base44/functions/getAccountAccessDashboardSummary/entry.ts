import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { computeDashboardSummary } from '../../shared/accountAccessDashboardSummary.js';

/**
 * getAccountAccessDashboardSummary
 *
 * Expanded aggregated summary of dealer adoption and activity for the Admin
 * Dashboard "Account Access & Credits" panel. Admin-only. Read-only: never
 * creates, updates, or deletes any account, membership, project, ledger or
 * audit record.
 *
 * Returns:
 *   liveDealerAccounts      — dealer accounts with BOTH indicators green
 *                            (Approved + Active, valid access term) — current
 *                            position, independent of the 30-day window
 *   newlyActivated          — accounts that became fully live within 30 days
 *   newDealerProjects       — genuinely new projects by dealer accounts within
 *                            30 days (excludes internal, archived, and test
 *                            projects; includes promotion/credit-created projects)
 *   newIncompleteActivations — accounts with activation activity within 30 days
 *                              that remain incomplete (not fully live)
 *   newAccounts             — new dealer Account records created within 30 days
 *                            (bulk provisioning, NOT genuine adoption — retained
 *                            for detailed reporting but not shown as a prominent
 *                            adoption metric)
 *   lostActiveAccess        — previously-live dealer accounts that lost access
 *                            (expiry or suspension) within 30 days
 *   windowStart             — ISO timestamp marking the start of the 30-day window
 *   needsAttention          — current unresolved issues requiring support,
 *                            regardless of age (failed activations, incomplete
 *                            activations, pending acceptance, identity mapping,
 *                            access renewal)
 *   newlyActivatedDealers   — recently activated dealers with project counts and
 *                            access expiry, including those with zero projects
 *   latestActivity          — ten most recent qualifying adoption activities
 *
 * Data authority: persisted account, membership, activation, audit and project
 * records. The admin's last visit is never used as a reporting cutoff.
 */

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

    // Parallel service-role reads. Fetch broad datasets so Needs Attention can
    // show unresolved issues regardless of age, and project counts for newly
    // activated dealers can be computed from all projects.
    const [accountsPage, membershipsPage, auditPage, projectsPage, portalPage] =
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
          {},
          { sort: '-occurred_at', limit: 1000 }
        ),
        base44.asServiceRole.entities.Project.filter(
          {},
          { sort: '-created_date', limit: 500 }
        ),
        base44.asServiceRole.entities.PortalIdentity.filter(
          {},
          { sort: '-created_date', limit: 500 }
        ),
      ]);

    // Filter to genuine dealer accounts (exclude INTERNAL group).
    const accounts = (accountsPage?.items || []).filter(
      (a: any) =>
        a?.account_type === 'dealer' &&
        a?.dealer_group !== 'INTERNAL'
    );

    const summary = computeDashboardSummary({
      accounts,
      memberships: membershipsPage?.items || [],
      audits: auditPage?.items || [],
      projects: projectsPage?.items || [],
      portalIdentities: portalPage?.items || [],
      nowMs,
    });

    return Response.json(summary, {
      headers: { 'cache-control': 'no-store' },
    });
  } catch (error) {
    return Response.json(
      { error: error?.message || 'Failed to load account access summary.' },
      { status: 500 }
    );
  }
}