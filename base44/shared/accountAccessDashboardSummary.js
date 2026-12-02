/**
 * Pure computation module for the Admin Dashboard dealer adoption summary.
 *
 * Takes raw entity arrays fetched by the backend function and returns compact
 * headline metrics, a Needs Attention list, a Newly Activated Dealers list, and
 * a Latest Activity feed. No SDK calls, no side effects — the entry.ts handles
 * auth and data fetching, this module does the derivation.
 *
 * Reporting period: a fixed rolling 30-day window for activity metrics. Needs
 * Attention shows current unresolved issues regardless of age. Opening the
 * dashboard never resets any counter.
 */

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const RENEWAL_WARNING_MS = 14 * 24 * 60 * 60 * 1000;
const TEST_PROJECT_NAME_RE = /\btest\b/i;

// Audit actions that represent genuine adoption activity for the feed.
const FEED_ACTIVATION_ACTIONS = new Set([
  'SOUNDPROOF_TERM_STARTED',
  'SOUNDPROOF_RENEWED',
  'SOUNDPROOF_SUSPEND',
  'PORTAL_ACTIVATION_REQUESTED',
]);

// Audit actions that indicate an activation process was started.
const ACTIVATION_AUDIT_ACTIONS = new Set([
  'SOUNDPROOF_ENABLE',
  'SOUNDPROOF_TERM_STARTED',
  'SOUNDPROOF_RENEWED',
  'ACCESS_CHANGED',
  'INVITATION_ACCEPTED',
  'INVITED',
  'PORTAL_ACTIVATION_REQUESTED',
]);

const SUSPEND_ACTION = 'SOUNDPROOF_SUSPEND';

/**
 * @param {object} params
 * @param {any[]} params.accounts       All dealer Account records (pre-filtered to dealer type).
 * @param {any[]} params.memberships    All AccountMembership records.
 * @param {any[]} params.audits         AccountUserAudit records (broad, not just 30-day).
 * @param {any[]} params.projects       Project records (all, not just 30-day).
 * @param {any[]} params.portalIdentities PortalIdentity records.
 * @param {number} params.nowMs         Current time in milliseconds.
 */
export function computeDashboardSummary({
  accounts,
  memberships,
  audits,
  projects,
  portalIdentities,
  nowMs,
}) {
  const windowStartMs = nowMs - THIRTY_DAYS_MS;
  const windowStart = new Date(windowStartMs).toISOString();

  // Index memberships by account_id.
  const membersByAccount = new Map();
  for (const m of memberships) {
    const aid = m?.account_id;
    if (!aid) continue;
    if (!membersByAccount.has(aid)) membersByAccount.set(aid, []);
    membersByAccount.get(aid).push(m);
  }

  // Index audits by account_id, and by action for quick lookups.
  const auditsByAccount = new Map();
  const auditsByAction = new Map();
  for (const a of audits) {
    const aid = a?.account_id;
    if (aid) {
      if (!auditsByAccount.has(aid)) auditsByAccount.set(aid, []);
      auditsByAccount.get(aid).push(a);
    }
    const action = a?.action;
    if (action) {
      if (!auditsByAction.has(action)) auditsByAction.set(action, []);
      auditsByAction.get(action).push(a);
    }
  }

  // Index portal identities by account_id.
  const portalByAccount = new Map();
  for (const p of portalIdentities) {
    const aid = p?.account_id;
    if (aid && !portalByAccount.has(aid)) portalByAccount.set(aid, p);
  }

  // Index genuine dealer projects by account_id (exclude internal, archived, test).
  const projectsByAccount = new Map();
  for (const p of projects) {
    const tier = p?.commercial_tier;
    if (tier === 'INTERNAL') continue;
    const lifecycle = p?.lifecycle_status;
    if (lifecycle === 'Archived') continue;
    const name = p?.name || '';
    if (TEST_PROJECT_NAME_RE.test(name)) continue;
    const aid = p?.account_id;
    if (!aid) continue;
    if (!projectsByAccount.has(aid)) projectsByAccount.set(aid, []);
    projectsByAccount.get(aid).push(p);
  }

  // Set of dealer account IDs (excluding INTERNAL group).
  const dealerAccountIds = new Set(accounts.map((a) => a.id));
  const accountNameById = new Map();
  for (const a of accounts) accountNameById.set(a.id, a.name);

  // --- Headline metrics ---
  let liveDealerAccounts = 0;
  let newlyActivated = 0;
  let newDealerProjects = 0;
  let newIncompleteActivations = 0;
  let newAccounts = 0;
  let lostActiveAccess = 0;

  // --- Needs Attention (current unresolved issues, regardless of age) ---
  const needsAttention = [];

  // --- Newly Activated Dealers (activated within 30 days, with project details) ---
  const newlyActivatedDealers = [];

  // --- Latest Activity feed (target 10 items) ---
  const activityFeed = [];

  // Helper: get most recent audit for an account matching a set of actions.
  const latestAudit = (accountId, actionSet) => {
    const acctAudits = auditsByAccount.get(accountId) || [];
    let best = null;
    for (const a of acctAudits) {
      if (!actionSet.has(a?.action)) continue;
      const ts = a?.occurred_at;
      if (!ts) continue;
      if (!best || new Date(ts).getTime() > new Date(best.occurred_at).getTime()) {
        best = a;
      }
    }
    return best;
  };

  // Helper: get most recent membership activity timestamp for an account.
  const latestMembershipActivity = (accountId) => {
    const members = membersByAccount.get(accountId) || [];
    let best = null;
    for (const m of members) {
      for (const stamp of [m?.accepted_at, m?.invited_at, m?.created_date]) {
        if (!stamp) continue;
        if (!best || new Date(stamp).getTime() > new Date(best).getTime()) {
          best = stamp;
        }
      }
    }
    return best;
  };

  // Helper: check if account has any activation-related activity.
  const hasActivationActivity = (accountId) => {
    const members = membersByAccount.get(accountId) || [];
    if (members.length > 0) return true;
    const acctAudits = auditsByAccount.get(accountId) || [];
    return acctAudits.some((a) => ACTIVATION_AUDIT_ACTIONS.has(a?.action));
  };

  // Suspend audit accounts in the 30-day window (for lostActiveAccess metric).
  const suspendAuditAccounts30d = new Set();
  for (const a of audits) {
    if (a?.action !== SUSPEND_ACTION) continue;
    const ts = a?.occurred_at;
    if (!ts) continue;
    if (new Date(ts).getTime() > windowStartMs) {
      suspendAuditAccounts30d.add(a?.account_id);
    }
  }

  for (const account of accounts) {
    const members = membersByAccount.get(account.id) || [];
    const occupied = members.filter((m) =>
      ['pending', 'active'].includes(m?.status || 'pending')
    );
    const hasActiveMember = occupied.some((m) => (m?.status || 'pending') === 'active');
    const hasPendingMember = occupied.some((m) => (m?.status || 'pending') === 'pending');

    // Determine live status (same logic as accountAccessStatus.js).
    const isEligible = account?.soundproof_eligible === true;
    const expiry = account?.soundproof_access_expires_at;
    const expiryMs = expiry ? new Date(expiry).getTime() : null;
    const isExpired = expiryMs !== null && expiryMs < nowMs;
    const isExpiringSoon =
      expiryMs !== null && expiryMs >= nowMs && expiryMs < nowMs + RENEWAL_WARNING_MS;

    let activationLabel = 'Not Activated';
    if (account?.status === 'suspended') {
      activationLabel = 'Suspended';
    } else if (expiry && (account?.status === 'active' || account?.status === 'trial') && isExpired) {
      activationLabel = 'Expired';
    } else if (account?.status === 'inactive') {
      activationLabel = 'Not Activated';
    } else if (occupied.length === 0) {
      activationLabel = 'Not Activated';
    } else if (!hasActiveMember) {
      activationLabel = 'Invitation Pending';
    } else {
      activationLabel = 'Active';
    }

    const isLive = isEligible && activationLabel === 'Active';

    // --- Live dealer accounts (current position) ---
    if (isLive) {
      liveDealerAccounts += 1;

      // Newly activated within 30 days.
      const activatedAt = account?.first_activated_at;
      if (activatedAt) {
        const ms = new Date(activatedAt).getTime();
        if (Number.isFinite(ms) && ms > windowStartMs) {
          newlyActivated += 1;

          // Add to activity feed.
          activityFeed.push({
            account_id: account.id,
            dealer_name: account.name,
            activity_type: 'activation',
            project_name: null,
            date: activatedAt,
          });

          // Add to newly activated dealers list.
          const acctProjects = projectsByAccount.get(account.id) || [];
          const projectDates = acctProjects
            .map((p) => p?.created_date)
            .filter(Boolean)
            .map((d) => new Date(d).getTime())
            .filter(Number.isFinite);
          const latestProjectDate = projectDates.length > 0
            ? new Date(Math.max(...projectDates)).toISOString()
            : null;

          newlyActivatedDealers.push({
            account_id: account.id,
            name: account.name,
            first_activated_at: activatedAt,
            project_count: acctProjects.length,
            latest_project_date: latestProjectDate,
            access_expires_at: expiry || null,
            has_first_project: acctProjects.length > 0,
          });
        }
      }
    }

    // --- New accounts (30-day, kept for detail but not prominent) ---
    const createdAt = account?.created_date;
    if (createdAt) {
      const ms = new Date(createdAt).getTime();
      if (Number.isFinite(ms) && ms > windowStartMs) {
        newAccounts += 1;
      }
    }

    // --- Needs Attention (current unresolved issues) ---
    // Priority: failed_activation > access_renewal > pending_acceptance > incomplete_activation
    let attentionIssue = null;

    if (activationLabel === 'Suspended') {
      const suspendAudit = latestAudit(account.id, new Set([SUSPEND_ACTION]));
      attentionIssue = {
        account_id: account.id,
        name: account.name,
        issue_type: 'failed_activation',
        issue_label: 'Suspended',
        latest_activity_date: suspendAudit?.occurred_at || latestMembershipActivity(account.id) || createdAt || null,
        failure_reason: suspendAudit?.details?.note || suspendAudit?.after_access_level || null,
        suggested_action: 'Review the suspension and restore access if appropriate',
      };
    } else if (activationLabel === 'Expired' && expiryMs !== null) {
      attentionIssue = {
        account_id: account.id,
        name: account.name,
        issue_type: 'access_renewal',
        issue_label: 'Access expired',
        latest_activity_date: expiry,
        failure_reason: null,
        suggested_action: 'Renew the access term or contact the dealer about renewal',
      };
    } else if (isLive && isExpiringSoon && expiryMs !== null) {
      // Live account expiring within 14 days — proactive renewal warning.
      const daysLeft = Math.ceil((expiryMs - nowMs) / (24 * 60 * 60 * 1000));
      attentionIssue = {
        account_id: account.id,
        name: account.name,
        issue_type: 'access_renewal',
        issue_label: `Expires in ${daysLeft} days`,
        latest_activity_date: expiry,
        failure_reason: null,
        suggested_action: 'Renew the access term before it expires',
      };
    } else if (hasPendingMember) {
      const pendingMember = occupied.find((m) => (m?.status || 'pending') === 'pending');
      attentionIssue = {
        account_id: account.id,
        name: account.name,
        issue_type: 'pending_acceptance',
        issue_label: 'Invitation pending',
        latest_activity_date: pendingMember?.invited_at || pendingMember?.created_date || createdAt || null,
        failure_reason: null,
        suggested_action: 'Follow up with the dealer to accept their invitation',
      };
    } else if (!isLive && hasActivationActivity(account.id)) {
      // Incomplete activation: process started but account not yet live.
      const latestAct = latestMembershipActivity(account.id);
      const activationAudit = latestAudit(account.id, ACTIVATION_AUDIT_ACTIONS);
      const latestDate = [latestAct, activationAudit?.occurred_at, createdAt]
        .filter(Boolean)
        .map((d) => new Date(d).getTime())
        .filter(Number.isFinite)
        .reduce((max, ms) => (ms > max ? ms : max), 0);

      attentionIssue = {
        account_id: account.id,
        name: account.name,
        issue_type: 'incomplete_activation',
        issue_label: 'Activation incomplete',
        latest_activity_date: latestDate > 0 ? new Date(latestDate).toISOString() : null,
        failure_reason: null,
        suggested_action: 'Review the activation steps for this account',
      };
    }

    // Identity mapping: only flag if a PortalIdentity binding has expired.
    if (!attentionIssue) {
      const portal = portalByAccount.get(account.id);
      if (portal?.binding_expires_at) {
        const bindingMs = new Date(portal.binding_expires_at).getTime();
        if (Number.isFinite(bindingMs) && bindingMs < nowMs) {
          attentionIssue = {
            account_id: account.id,
            name: account.name,
            issue_type: 'identity_mapping',
            issue_label: 'Portal identity binding expired',
            latest_activity_date: portal.binding_expires_at,
            failure_reason: null,
            suggested_action: 'Re-verify the Partner Portal identity mapping',
          };
        }
      }
    }

    if (attentionIssue) {
      needsAttention.push(attentionIssue);
    }

    // --- 30-day metrics for incomplete and lost access ---
    if (!isLive) {
      // New incomplete activations within 30 days.
      const startedSince =
        (latestMembershipActivity(account.id) &&
          new Date(latestMembershipActivity(account.id)).getTime() > windowStartMs) ||
        (auditsByAccount.get(account.id) || []).some((a) =>
          ACTIVATION_AUDIT_ACTIONS.has(a?.action) &&
          a?.occurred_at &&
          new Date(a.occurred_at).getTime() > windowStartMs
        );
      if (startedSince) {
        newIncompleteActivations += 1;

        // Add incomplete activation to activity feed (only if in 30-day window).
        const latestDate = [latestMembershipActivity(account.id),
          (latestAudit(account.id, ACTIVATION_AUDIT_ACTIONS) || {}).occurred_at]
          .filter(Boolean)
          .map((d) => new Date(d).getTime())
          .filter((ms) => ms > windowStartMs);
        if (latestDate.length > 0) {
          activityFeed.push({
            account_id: account.id,
            dealer_name: account.name,
            activity_type: 'incomplete',
            project_name: null,
            date: new Date(Math.max(...latestDate)).toISOString(),
          });
        }
      }

      // Lost active access within 30 days.
      const firstActivatedAt = account?.first_activated_at
        ? new Date(account.first_activated_at).getTime()
        : null;
      const wasActivatedBefore = firstActivatedAt !== null;

      if (wasActivatedBefore) {
        let expiredSince = false;
        if (expiryMs !== null && expiryMs < nowMs && expiryMs > windowStartMs) {
          expiredSince = true;
        }
        const suspendedSince = suspendAuditAccounts30d.has(account.id);
        if (
          (activationLabel === 'Expired' && expiredSince) ||
          (activationLabel === 'Suspended' && suspendedSince)
        ) {
          lostActiveAccess += 1;
          if (activationLabel === 'Suspended') {
            activityFeed.push({
              account_id: account.id,
              dealer_name: account.name,
              activity_type: 'suspended',
              project_name: null,
              date: (latestAudit(account.id, new Set([SUSPEND_ACTION])) || {}).occurred_at || null,
            });
          }
        }
      }
    }
  }

  // --- New dealer projects (30-day count + activity feed entries) ---
  for (const project of projects) {
    const tier = project?.commercial_tier;
    if (tier === 'INTERNAL') continue;
    const aid = project?.account_id;
    if (!aid || !dealerAccountIds.has(aid)) continue;
    const lifecycle = project?.lifecycle_status;
    if (lifecycle === 'Archived') continue;
    const projectName = project?.name || '';
    if (TEST_PROJECT_NAME_RE.test(projectName)) continue;

    const createdDate = project?.created_date;
    if (!createdDate) continue;
    const createdMs = new Date(createdDate).getTime();
    if (!Number.isFinite(createdMs) || createdMs <= windowStartMs) continue;

    newDealerProjects += 1;
    activityFeed.push({
      account_id: aid,
      dealer_name: accountNameById.get(aid) || null,
      activity_type: 'new_project',
      project_name: projectName,
      date: createdDate,
    });
  }

  // --- Renewal activity feed entries (from SOUNDPROOF_RENEWED audits) ---
  for (const a of audits) {
    if (a?.action !== 'SOUNDPROOF_RENEWED') continue;
    const ts = a?.occurred_at;
    if (!ts) continue;
    if (new Date(ts).getTime() <= windowStartMs) continue;
    activityFeed.push({
      account_id: a?.account_id || null,
      dealer_name: accountNameById.get(a?.account_id) || a?.actor_email || null,
      activity_type: 'renewal',
      project_name: null,
      date: ts,
    });
  }

  // Sort activity feed by date descending, take 10.
  activityFeed.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const latestActivity = activityFeed.slice(0, 10);

  // Sort needs attention by latest activity date descending.
  needsAttention.sort((a, b) => {
    const aMs = a.latest_activity_date ? new Date(a.latest_activity_date).getTime() : 0;
    const bMs = b.latest_activity_date ? new Date(b.latest_activity_date).getTime() : 0;
    return bMs - aMs;
  });

  // Sort newly activated dealers by first_activated_at descending.
  newlyActivatedDealers.sort((a, b) =>
    new Date(b.first_activated_at).getTime() - new Date(a.first_activated_at).getTime()
  );

  return {
    liveDealerAccounts,
    newlyActivated,
    newDealerProjects,
    newIncompleteActivations,
    newAccounts,
    lostActiveAccess,
    windowStart,
    needsAttention,
    newlyActivatedDealers,
    latestActivity,
  };
}