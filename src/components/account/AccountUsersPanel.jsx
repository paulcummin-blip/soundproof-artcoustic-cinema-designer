import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Clock3, FolderPlus, LogIn, MailPlus, Pencil, RefreshCw, ShieldCheck, Trash2, Users } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { ACCESS_LABELS, ACCESS_LEVELS } from "@/lib/accountAccess";
import AllowanceEditor from "@/components/account/AllowanceEditor";
import EditMemberDialog from "@/components/account/EditMemberDialog";

const LEVELS = Object.values(ACCESS_LEVELS);

function apiMessage(error, fallback) {
  return error?.response?.data?.message
    || error?.data?.message
    || error?.message
    || fallback;
}

function displayDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Compact activity timestamp: "Today, 18:12" for today, else "28 Nov, 18:12".
function activityWhen(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return `Today, ${time}`;
  const day = date.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  return `${day}, ${time}`;
}

function statusClass(status) {
  if (status === "active") return "border-green-200 bg-green-50 text-green-800";
  if (status === "pending") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-slate-200 bg-slate-50 text-slate-600";
}

export default function AccountUsersPanel({ accountId = null, projects = [] }) {
  const masterView = Boolean(accountId);
  const [data, setData] = useState(null);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [accessLevel, setAccessLevel] = useState(() => String(ACCESS_LEVELS.FULL_ACCESS));
  const [makeAdmin, setMakeAdmin] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshWarning, setRefreshWarning] = useState("");
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setError("");
    setRefreshWarning("");
    setBusy("load");
    try {
      const response = await base44.functions.invoke("manageAccountUsers", {
        action: "list",
        ...(accountId ? { account_id: accountId } : {}),
      });
      setData(response?.data || null);
    } catch (err) {
      setError(apiMessage(err, "Users could not be loaded."));
    } finally {
      setBusy("");
    }
  }, [accountId]);

  useEffect(() => {
    load();
  }, [load]);

  const activeAdmin = useMemo(
    () => data?.members?.find((member) =>
      member.is_account_admin && (member.status === "active" || member.status === "pending")
    ),
    [data],
  );

  // Master-Admin Users & Activity enrichment. Uses only existing authoritative
  // records: project created_by_id for "Projects created", and the account-user
  // audit trail for "Last activity". No values are invented — missing data shows
  // an explicit unavailable state.
  const projectsByCreator = useMemo(() => {
    const map = {};
    for (const p of (projects || [])) {
      const uid = p?.created_by_id;
      if (uid && String(uid).trim()) {
        map[uid] = (map[uid] || 0) + 1;
      }
    }
    return map;
  }, [projects]);

  const lastActivityByEmail = useMemo(() => {
    const map = {};
    for (const a of (data?.audits || [])) {
      const e = (a?.target_email || '').trim().toLowerCase();
      if (!e) continue;
      const t = a?.occurred_at ? Date.parse(a.occurred_at) : NaN;
      if (!Number.isFinite(t)) continue;
      if (!map[e] || t > map[e]) map[e] = t;
    }
    return map;
  }, [data]);

  // Resolve audit emails to verified full names for the activity feed. Members
  // carry full_name + email; a PROJECT_CREATED audit also stores creator_name in
  // its details, so project events show the creator even without a membership.
  const nameByEmail = useMemo(() => {
    const map = {};
    for (const m of (data?.members || [])) {
      const e = (m?.email || '').trim().toLowerCase();
      if (e && m?.full_name) map[e] = m.full_name;
    }
    return map;
  }, [data]);

  const resolveName = useCallback((email) => {
    const e = (email || '').trim().toLowerCase();
    return e ? (nameByEmail[e] || null) : null;
  }, [nameByEmail]);

  useEffect(() => {
    if (masterView && data && !activeAdmin) setMakeAdmin(true);
  }, [masterView, data, activeAdmin]);

  async function run(action, payload, successMessage) {
    setError("");
    setNotice("");
    setRefreshWarning("");
    setBusy(payload?.membership_id || action);
    try {
      const response = await base44.functions.invoke("manageAccountUsers", {
        action,
        ...(accountId ? { account_id: accountId } : {}),
        ...payload,
      });
      const result = response?.data;
      if (result?.mutation_saved) {
        // The membership change was saved, but the display refresh failed. Keep
        // the existing rows and offer a Refresh action that only re-reads the
        // list — no repeated mutation, no duplicate audit entry.
        setRefreshWarning(result.refresh_warning || "Change saved. Refresh the user list.");
      } else {
        setData(result || null);
        setNotice(successMessage);
      }
      return true;
    } catch (err) {
      setError(apiMessage(err, "The change could not be completed."));
      return false;
    } finally {
      setBusy("");
    }
  }

  async function invite(event) {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError("Enter an email address.");
      return;
    }

    const invited = await run("invite", {
      email: cleanEmail,
      full_name: fullName.trim(),
      access_level: makeAdmin ? ACCESS_LEVELS.FULL_ACCESS : accessLevel,
      is_account_admin: masterView && makeAdmin,
    }, `User access created for ${cleanEmail}.`);

    if (invited) {
      setEmail("");
      setFullName("");
      setAccessLevel(ACCESS_LEVELS.FULL_ACCESS);
      setMakeAdmin(false);
    }
  }

  async function remove(member) {
    if (!window.confirm(`Remove ${member.email} from this account? They will lose access immediately.`)) return;
    await run("remove", { membership_id: member.id }, `${member.email} was removed.`);
  }

  if (busy === "load" && !data) {
    return (
      <div className="rounded-xl border border-[#DCDBD6] bg-white p-10 text-center text-sm text-[#3E4349]">
        <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin" />
        Loading account users…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
        {error || "Users could not be loaded."}
        <button onClick={load} className="ml-3 font-semibold underline">Try again</button>
      </div>
    );
  }

  const members = data.members || [];
  const seats = data.seats || { used: 0, maximum: 5, remaining: 5 };
  const canInvite = seats.remaining > 0;

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[#DCDBD6] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex gap-3">
            <div className="rounded-lg bg-[#EEF2EF] p-2.5 text-[#213428]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="m-0 text-lg font-bold">{data.account?.name || "Account users"}</h2>
              <p className="mt-1 text-sm text-[#3E4349]">
                One account administrator plus up to {Math.max(0, (seats.maximum || 5) - 1)} additional users.
              </p>
            </div>
          </div>
          <div className="rounded-full border border-[#DCDBD6] px-3 py-1.5 text-sm font-semibold text-[#213428]">
            {seats.used} of {seats.maximum} logins used
          </div>
        </div>

        <form onSubmit={invite} className="mt-5 grid gap-3 border-t border-[#E7E5E1] pt-5 lg:grid-cols-[1fr_1.4fr_1fr_auto]">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#625143]">
              Full name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Jane Smith"
              disabled={!canInvite || busy === "invite"}
              className="w-full rounded-lg border border-[#DCDBD6] px-3 py-2 text-sm outline-none focus:border-[#213428] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#625143]">
              Email address
            </label>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="colleague@company.com"
              disabled={!canInvite || busy === "invite"}
              className="w-full rounded-lg border border-[#DCDBD6] px-3 py-2 text-sm outline-none focus:border-[#213428] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#625143]">
              Permission
            </label>
            {masterView && !activeAdmin ? (
              <select
                value={makeAdmin ? "ADMIN" : accessLevel}
                onChange={(event) => {
                  const isAdmin = event.target.value === "ADMIN";
                  setMakeAdmin(isAdmin);
                  if (!isAdmin) setAccessLevel(event.target.value);
                }}
                className="w-full rounded-lg border border-[#DCDBD6] bg-white px-3 py-2 text-sm outline-none focus:border-[#213428]"
              >
                <option value="ADMIN">Account Admin</option>
                {LEVELS.map((level) => <option key={level} value={level}>{ACCESS_LABELS[level]}</option>)}
              </select>
            ) : (
              <select
                value={accessLevel}
                onChange={(event) => setAccessLevel(event.target.value)}
                disabled={!canInvite}
                className="w-full rounded-lg border border-[#DCDBD6] bg-white px-3 py-2 text-sm outline-none focus:border-[#213428] disabled:bg-slate-50"
              >
                {LEVELS.map((level) => <option key={level} value={level}>{ACCESS_LABELS[level]}</option>)}
              </select>
            )}
          </div>
          <button
            type="submit"
            disabled={!canInvite || busy === "invite"}
            className="self-end inline-flex items-center justify-center gap-2 rounded-lg bg-[#213428] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MailPlus className="h-4 w-4" />
            {busy === "invite" ? "Sending…" : "Invite user"}
          </button>
        </form>

        {!canInvite && (
          <p className="mt-3 text-sm font-medium text-amber-800">
            All {seats.maximum} logins are in use. Remove an additional user before inviting another.
          </p>
        )}
        {data?.over_allowance && (
          <p className="mt-3 text-sm font-medium text-amber-800">
            This account has {seats.used} logins but its allowance is {seats.maximum}. New invitations are blocked until the Sound Proof master admin reviews the allowance.
          </p>
        )}
        {masterView && !activeAdmin && (
          <p className="mt-3 text-sm text-amber-800">
            This account has no primary administrator yet. Add that person first.
          </p>
        )}
        {error && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {notice && <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
        {refreshWarning && (
          <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            <div className="flex items-center justify-between gap-3">
              <span>{refreshWarning}</span>
              <button
                type="button"
                onClick={load}
                disabled={busy === "load"}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy === "load" ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          </div>
        )}
      </section>

      {masterView && data?.account && (
        <AllowanceEditor
          accountId={accountId}
          allowance={data.allowance ?? null}
          seatsUsed={seats.used}
          overAllowance={Boolean(data.over_allowance)}
          onChanged={() => load()}
        />
      )}

      <section className="overflow-hidden rounded-xl border border-[#DCDBD6] bg-white">
        <div className="border-b border-[#E7E5E1] px-5 py-4">
          <h2 className="m-0 text-base font-bold">Account logins</h2>
        </div>
        {members.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#3E4349]">No users have been added.</div>
        ) : (
          <div className="divide-y divide-[#E7E5E1]">
            {members.map((member) => {
              const rowBusy = busy === member.id;
              return (
                <div key={member.id} className="grid gap-3 px-5 py-4 lg:grid-cols-[1fr_120px_auto] lg:items-center">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[#1B1A1A]">{member.full_name || member.email}</span>
                      {member.is_account_admin && <ShieldCheck className="h-4 w-4 shrink-0 text-[#213428]" />}
                    </div>
                    {member.full_name && <div className="truncate text-xs text-[#625143]">{member.email}</div>}
                    <div className="mt-0.5 text-xs text-[#625143]">
                      {member.is_account_admin ? "Account Admin" : (member.access_label || ACCESS_LABELS[member.access_level] || "Full Access")}
                    </div>
                    {masterView && (
                      <div className="mt-1.5 flex flex-col gap-0.5 text-[11px] text-[#625143]">
                        <div>
                          <span className="font-semibold text-[#3E4349]">Last activity: </span>
                          {(() => {
                            const ts = lastActivityByEmail[(member.email || '').toLowerCase()];
                            return Number.isFinite(ts) ? displayDate(new Date(ts).toISOString()) : 'No activity recorded';
                          })()}
                        </div>
                        <div>
                          <span className="font-semibold text-[#3E4349]">Projects created: </span>
                          {(() => {
                            const count = member.user_id ? (projectsByCreator[member.user_id] || 0) : 0;
                            return count > 0 ? count : '—';
                          })()}
                        </div>
                        <div>
                          <span className="font-semibold text-[#3E4349]">
                            {member.accepted_at ? 'Activated: ' : member.invited_at ? 'Invited: ' : 'Date: '}
                          </span>
                          {displayDate(member.accepted_at || member.invited_at)}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${statusClass(member.status)}`}>
                      {member.status}
                    </span>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(member)}
                      disabled={rowBusy}
                      title="Edit user"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDBD6] px-3 py-1.5 text-sm font-semibold text-[#1B1A1A] hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Pencil className="h-4 w-4" />
                      Edit
                    </button>
                    {member.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => run("resend", { membership_id: member.id }, `Invitation resent to ${member.email}.`)}
                        disabled={rowBusy}
                        title="Resend invitation"
                        className="rounded-lg border border-[#DCDBD6] p-2 text-[#3E4349] hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-4 w-4 ${rowBusy ? "animate-spin" : ""}`} />
                      </button>
                    )}
                    {!member.is_account_admin && (member.status === "active" || member.status === "pending") && (
                      <button
                        type="button"
                        onClick={() => remove(member)}
                        disabled={rowBusy}
                        title="Remove user"
                        className="rounded-lg border border-red-200 p-2 text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[#DCDBD6] bg-white">
        <div className="flex items-center gap-2 border-b border-[#E7E5E1] px-5 py-4">
          <Clock3 className="h-4 w-4 text-[#625143]" />
          <h2 className="m-0 text-base font-bold">Recent account-user activity</h2>
        </div>
        {(data.audits || []).length === 0 ? (
          <div className="p-6 text-sm text-[#3E4349]">No account-user activity recorded yet.</div>
        ) : (
          <div className="divide-y divide-[#E7E5E1]">
            {(data.audits || []).slice(0, 20).map((audit) => {
              const isProject = audit.action === 'PROJECT_CREATED';
              const isLogin = audit.action === 'USER_LOGIN_RECORDED';
              const details = audit.details || {};
              const creatorName = isProject
                ? (details.creator_name || resolveName(audit.target_email) || audit.target_email || 'Unknown user')
                : (resolveName(audit.target_email) || audit.target_email || 'Unknown user');
              const projectName = details.project_name || null;
              const clientName = details.client_name || null;

              if (isProject) {
                return (
                  <div key={audit.id} className="flex items-start gap-3 px-5 py-3.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EDF3EF] text-[#213428]">
                      <FolderPlus className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#213428]">
                        New project started
                      </div>
                      <div className="truncate text-sm font-semibold text-[#1B1A1A]">{creatorName}</div>
                      <div className="truncate text-sm text-[#3E4349]">
                        {projectName || 'Untitled project'}
                        {clientName ? ` — ${clientName}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-xs text-[#625143]">{activityWhen(audit.occurred_at)}</div>
                  </div>
                );
              }

              if (isLogin) {
                return (
                  <div key={audit.id} className="flex items-start gap-3 px-5 py-3.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F1EE] text-[#625143]">
                      <LogIn className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-[#1B1A1A]">{creatorName}</div>
                      <div className="text-sm text-[#3E4349]">Logged in</div>
                    </div>
                    <div className="shrink-0 text-xs text-[#625143]">{activityWhen(audit.occurred_at)}</div>
                  </div>
                );
              }

              const label = String(audit.action || '').replaceAll('_', ' ').toLowerCase()
                .replace(/\b\w/g, (c) => c.toUpperCase());
              return (
                <div key={audit.id} className="flex items-start gap-3 px-5 py-3.5">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F1EE] text-[#625143]">
                    <Clock3 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[#1B1A1A]">{creatorName}</div>
                    <div className="text-sm text-[#3E4349]">
                      {label}
                      {audit.actor_email && audit.actor_email !== audit.target_email
                        ? ` by ${resolveName(audit.actor_email) || audit.actor_email}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 text-xs text-[#625143]">{activityWhen(audit.occurred_at)}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {editing && (
        <EditMemberDialog
          member={editing}
          accountId={accountId}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
}