import React, { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { base44 } from "@/api/base44Client";

const DEFAULT_ALLOWANCE = 5;

function apiMessage(error, fallback) {
  return error?.response?.data?.message || error?.data?.message || error?.message || fallback;
}

/**
 * Master-admin control for a per-account user (login seat) allowance.
 * Shown only inside the Master Admin account-detail Users & Membership view.
 * The account administrator cannot change their own allowance — this control
 * is gated to the Sound Proof Master Admin on the backend (set_allowance).
 */
export default function AllowanceEditor({ accountId = null, allowance = null, seatsUsed = 0, overAllowance = false, onChanged }) {
  const [value, setValue] = useState(allowance == null ? "" : String(allowance));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setValue(allowance == null ? "" : String(allowance));
  }, [allowance]);

  const effective = (() => {
    if (value === "") return DEFAULT_ALLOWANCE;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_ALLOWANCE;
  })();

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await base44.functions.invoke("manageAccountUsers", {
        action: "set_allowance",
        ...(accountId ? { account_id: accountId } : {}),
        user_allowance: value === "" ? null : Number(value),
      });
      const data = res?.data;
      if (data?.mutation_saved) {
        setNotice("Allowance saved. Refresh the list to see the updated summary.");
      } else {
        setNotice("User allowance updated.");
        onChanged?.(data);
      }
    } catch (err) {
      setError(apiMessage(err, "The allowance could not be updated."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-[#DCDBD6] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex gap-3">
          <div className="rounded-lg bg-[#EEF2EF] p-2.5 text-[#213428]">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h2 className="m-0 text-base font-bold">User allowance</h2>
            <p className="mt-1 text-sm text-[#3E4349]">
              Master-admin control. Sets how many logins this account may use. Blank uses the standard default of {DEFAULT_ALLOWANCE}.
            </p>
          </div>
        </div>
        <div className="rounded-full border border-[#DCDBD6] px-3 py-1.5 text-sm font-semibold text-[#213428]">
          {seatsUsed} of {effective} logins used
        </div>
      </div>

      <form onSubmit={save} className="mt-5 grid gap-3 border-t border-[#E7E5E1] pt-5 sm:grid-cols-[1fr_auto]">
        <div>
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#625143]">
            Permitted logins
          </label>
          <input
            type="number"
            min="1"
            step="1"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={String(DEFAULT_ALLOWANCE)}
            disabled={busy}
            className="w-full rounded-lg border border-[#DCDBD6] px-3 py-2 text-sm outline-none focus:border-[#213428] disabled:bg-slate-50"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="self-end inline-flex items-center justify-center gap-2 rounded-lg bg-[#213428] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save allowance"}
        </button>
      </form>

      {overAllowance && (
        <p className="mt-3 text-sm font-medium text-amber-800">
          This account has {seatsUsed} logins but its allowance is {effective}. New invitations are blocked. Existing users are retained.
        </p>
      )}
      {error && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
    </section>
  );
}