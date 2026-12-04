import { useState } from "react";
import { base44 } from "@/api/base44Client";

const PROJECT_ID = "6b0eaa28633190ecc40e3f2d";

export default function ControlledSavePilot() {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run(activate) {
    const previous = status;
    setBusy(true);
    setStatus(null);
    setMessage("");
    try {
      const body = { action: activate ? "activate_controlled_save" : "controlled_save_status", project_id: PROJECT_ID };
      if (activate) {
        body.project_revision = previous.project_revision;
        body.version_revision = previous.version_revision;
      }
      const { data } = await base44.functions.invoke("projectSharePilot", body);
      if (!activate && data?.project_revision && data?.version_revision) {
        setStatus(data);
      } else if (activate && data?.controlled_save_ready === true &&
          data.project_controlled === true && data.version_controlled === true) {
        setStatus({ ...previous, ...data, can_activate: false });
        setMessage("Controlled save verified on both records.");
      } else {
        setMessage("The response did not confirm the expected state. Refresh status and reconcile before continuing.");
      }
    } catch (error) {
      const data = error?.response?.data;
      if (activate && data?.error === "CUTOVER_RECONCILIATION_REQUIRED") {
        setStatus({ ...previous, ...data, can_activate: false });
        setMessage("Activation was partial or uncertain. Refresh status and reconcile the saved records before retrying.");
      } else if (activate && data?.error === "CUTOVER_REVISION_CHANGED") {
        setMessage("A saved revision changed. Refresh status and verify the saved records before retrying.");
      } else {
        setMessage(activate
          ? "Activation was not confirmed. Refresh status before retrying."
          : "Pilot status is unavailable. Check that you are signed in as the pilot owner.");
      }
    } finally {
      setBusy(false);
    }
  }

  // Restricted: invokes the existing owner-authorised grant action for the one
  // fixed pilot project only. The handler re-validates identity, ownership,
  // recipient eligibility and refuses duplicate grants.
  async function shareWithPaul() {
    setBusy(true);
    setMessage("");
    try {
      const { data } = await base44.functions.invoke("projectSharePilot", { action: "grant", project_id: PROJECT_ID });
      if (data?.active === true) {
        setMessage("Server confirmed: sharing with paul@artcoustic.com is Active.");
        setStatus((s) => (s ? { ...s, sharing_active: true } : s));
      } else {
        setMessage("The server did not confirm active sharing. Refresh pilot status.");
      }
    } catch (error) {
      const code = error?.response?.data?.error;
      setMessage(code === "GRANT_CONFLICT" || code === "GRANT_CHANGED"
        ? "Sharing state conflict reported by the server. Refresh pilot status and verify before retrying."
        : "Sharing was refused by the server. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="controlled-pilot-title" className="mb-6 rounded-lg border p-4">
      <h2 id="controlled-pilot-title" className="font-semibold">Controlled-save pilot</h2>
      <p className="text-sm">Internal test project · Original Design</p>
      {status && (
        <dl className="my-3 grid grid-cols-2 gap-2 text-sm">
          <dt>Project and version</dt><dd>{status.project_name} · {status.version_name}</dd>
          <dt>Sharing</dt><dd>{status.sharing_active ? "Active" : "Inactive"}</dd>
          <dt>Project protected</dt><dd>{status.project_controlled ? "Yes" : "No"}</dd>
          <dt>Version protected</dt><dd>{status.version_controlled ? "Yes" : "No"}</dd>
          <dt>Temporary cutover switch</dt><dd>{status.cutover_enabled ? "On" : "Off"}</dd>
          <dt>Collaborative editing switch</dt><dd>{status.editing_enabled ? "On" : "Off"}</dd>
        </dl>
      )}
      {message && <p role="status" className="my-2 text-sm">{message}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="rounded border px-3 py-1" disabled={busy} onClick={() => run(false)}>
          Refresh pilot status
        </button>
        <button type="button" className="rounded border px-3 py-1 disabled:opacity-50"
          disabled={busy || !status || status.sharing_active === true} onClick={shareWithPaul}>
          Share test project with Paul
        </button>
        <button type="button" className="rounded border px-3 py-1 disabled:opacity-50"
          disabled={busy || !status?.can_activate} onClick={() => run(true)}>
          Activate controlled save
        </button>
      </div>
    </section>
  );
}