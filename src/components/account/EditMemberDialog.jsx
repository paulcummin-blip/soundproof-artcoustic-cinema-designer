import React, { useEffect, useState } from "react";
import { Save, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { ACCESS_LABELS, ACCESS_LEVELS } from "@/lib/accountAccess";

const LEVELS = Object.values(ACCESS_LEVELS);

function apiMessage(error, fallback) {
  return error?.response?.data?.message || error?.data?.message || error?.message || fallback;
}

/**
 * Edit dialog for a single account user / pending invitation.
 *
 * - Full name: edits AccountMembership.full_name (the verified display name)
 *   via the update_member action. Reflected across sidebar, activity, Master
 *   Admin details and project creator display.
 * - Permission (active, non-admin): edits access_level via change_access.
 * - Email (pending invitation): corrects via change_email, which resends the
 *   invitation to the new address and invalidates the previous one.
 * - Email (active user): read-only. Active-user email changes are deferred —
 *   they are managed by the platform to preserve the verified identity,
 *   attribution and activity history.
 */
export default function EditMemberDialog({ member, accountId = null, onClose, onSaved }) {
  const isPending = member?.status === "pending";
  const isAdmin = Boolean(member?.is_account_admin);
  const [fullName, setFullName] = useState(member?.full_name || "");
  const [accessLevel, setAccessLevel] = useState(member?.access_level || ACCESS_LEVELS.FULL_ACCESS);
  const [newEmail, setNewEmail] = useState(member?.email || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setFullName(member?.full_name || "");
    setAccessLevel(member?.access_level || ACCESS_LEVELS.FULL_ACCESS);
    setNewEmail(member?.email || "");
  }, [member?.id]);

  if (!member) return null;

  async function invoke(action, payload) {
    return base44.functions.invoke("manageAccountUsers", {
      action,
      ...(accountId ? { account_id: accountId } : {}),
      ...payload,
    });
  }

  async function save() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const nameChanged = fullName.trim().length > 0 && fullName.trim() !== (member.full_name || "");
      const accessChanged = !isAdmin && !isPending && accessLevel !== member.access_level;
      const emailChanged = isPending && newEmail.trim().toLowerCase() !== (member.email || "").toLowerCase();

      if (!nameChanged && !accessChanged && !emailChanged) {
        onClose();
        return;
      }

      if (emailChanged) {
        if (!newEmail.trim().includes("@")) {
          setError("Enter a valid replacement email address.");
          setBusy(false);
          return;
        }
        await invoke("change_email", { membership_id: member.id, new_email: newEmail.trim().toLowerCase() });
        setNotice("Invitation email corrected and resent.");
        onSaved();
        return;
      }

      if (nameChanged) {
        await invoke("update_member", { membership_id: member.id, full_name: fullName.trim() });
      }
      if (accessChanged) {
        await invoke("change_access", { membership_id: member.id, access_level: accessLevel });
      }
      onSaved();
    } catch (err) {
      setError(apiMessage(err, "The change could not be completed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl bg-white shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[#E7E5E1] px-5 py-4">
          <h2 className="m-0 text-base font-bold">Edit {isPending ? "invitation" : "user"}</h2>
          <button type="button" onClick={onClose} className="text-[#625143] hover:text-[#1B1A1A]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#625143]">Full name</label>
            <input
              type="text"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Display name"
              className="w-full rounded-lg border border-[#DCDBD6] px-3 py-2 text-sm outline-none focus:border-[#213428]"
            />
            <p className="mt-1 text-xs text-[#625143]">Shown across the sidebar, activity, Master Admin details and project creator display.</p>
          </div>

          {isPending ? (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#625143]">Email address</label>
              <input
                type="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                placeholder={member.email}
                className="w-full rounded-lg border border-[#DCDBD6] px-3 py-2 text-sm outline-none focus:border-[#213428]"
              />
              <p className="mt-1 text-xs text-[#625143]">Correcting the email resends the invitation to the new address and invalidates the previous one.</p>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#625143]">Email address</label>
              <input
                type="email"
                value={member.email || ""}
                disabled
                className="w-full rounded-lg border border-[#DCDBD6] bg-slate-50 px-3 py-2 text-sm text-[#625143]"
              />
              <p className="mt-1 text-xs text-[#625143]">Email changes for an active login are managed by the platform to preserve the verified identity, attribution and activity history.</p>
            </div>
          )}

          {!isPending && !isAdmin && (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#625143]">Permission</label>
              <select
                value={accessLevel}
                onChange={(event) => setAccessLevel(event.target.value)}
                className="w-full rounded-lg border border-[#DCDBD6] bg-white px-3 py-2 text-sm outline-none focus:border-[#213428]"
              >
                {LEVELS.map((level) => <option key={level} value={level}>{ACCESS_LABELS[level]}</option>)}
              </select>
            </div>
          )}
          {!isPending && isAdmin && (
            <p className="text-xs text-[#625143]">The account administrator always has Full Access.</p>
          )}
        </div>

        {error && <div className="mx-5 mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {notice && <div className="mx-5 mb-3 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

        <div className="flex justify-end gap-2 border-t border-[#E7E5E1] px-5 py-4">
          <button type="button" onClick={onClose} className="rounded-lg border border-[#DCDBD6] px-4 py-2 text-sm font-semibold text-[#3E4349] hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-[#213428] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </div>
  );
}