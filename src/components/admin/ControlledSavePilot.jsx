import { useState } from "react";
import { base44 } from "@/api/base44Client";

// Administrator cutover panel. It reads controlled-save status and activates
// controlled save for an authorised pilot project. It can never share a
// project: sharing and consent belong to the dealer who owns the project.
const DEFAULT_PROJECT_ID = "6b0eaa28633190ecc40e3f2d";

export default function ControlledSavePilot() {
  const [projectId, setProjectId] = useState(DEFAULT_PROJECT_ID);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run(activate) {
    const previous = status;
    setBusy(true);
    setStatus(null);
    setMessage("");
    try {
      const body = { action: activate ? "activate_controlled_save" : "controlled_save_status", project_id: projectId.trim() };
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
          : "Pilot status is unavailable. The project may not be an authorised pilot project, or the dealer has not shared it yet.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="controlled-pilot-title" className="mb-6 rounded-lg border p-4">
      <h2 id="controlled-pilot-title" className="font-semibold">Controlled-save pilot</h2>
      <label className="mt-2 block text-sm">
        Pilot project ID
        <input
          className="mt-1 block w-full max-w-md rounded border px-2 py-1 font-mono text-xs"
          value={projectId}
          onChange={(e) => { setProjectId(e.target.value); setStatus(null); setMessage(""); }}
          disabled={busy}
        />
      </label>
      {status && (
        <dl className="my-3 grid grid-cols-2 gap-2 text-sm">
          <dt>Project and version</dt><dd>{status.project_name} · {status.version_name}</dd>
          <dt>Dealer sharing</dt><dd>{status.sharing_active ? "Active" : "Not shared by the dealer"}</dd>
          <dt>Project protected</dt><dd>{status.project_controlled ? "Yes" : "No"}</dd>
          <dt>Version protected</dt><dd>{status.version_controlled ? "Yes" : "No"}</dd>
          <dt>Temporary cutover switch</dt><dd>{status.cutover_enabled ? "On" : "Off"}</dd>
          <dt>Collaborative editing switch</dt><dd>{status.editing_enabled ? "On" : "Off"}</dd>
        </dl>
      )}
      {message && <p role="status" className="my-2 text-sm">{message}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="rounded border px-3 py-1 disabled:opacity-50" disabled={busy || !projectId.trim()} onClick={() => run(false)}>
          Refresh pilot status
        </button>
        <button type="button" className="rounded border px-3 py-1 disabled:opacity-50"
          disabled={busy || !status?.can_activate} onClick={() => run(true)}>
          Activate controlled save
        </button>
      </div>
    </section>
  );
}