import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Switch } from "@/components/ui/switch";

// Paul's notification preference and test action. Rendered only for the
// intended recipient; the backend independently re-checks identity.
export default function ShareNotificationSettings({ user }) {
  const [enabled, setEnabled] = useState(user?.share_push_notifications !== false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function toggle(next) {
    setEnabled(next);
    setMessage("");
    try {
      await base44.auth.updateMe({ share_push_notifications: next });
    } catch {
      setEnabled(!next);
      setMessage("Could not save the preference.");
    }
  }

  async function sendTest() {
    setBusy(true);
    setMessage("");
    try {
      await base44.functions.invoke("sendTestShareNotification", {});
      setMessage("Test notification sent.");
    } catch {
      setMessage("Test notification could not be delivered. Check the Pushover settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-3 mb-3 rounded-md border border-brand-border bg-white p-3 text-xs" style={{ fontFamily: "Didact Gothic, sans-serif" }}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[#213428]">Notify me when a project is shared</span>
        <Switch checked={enabled} onCheckedChange={toggle} aria-label="Notify me when a project is shared" />
      </div>
      <button type="button" disabled={busy} onClick={sendTest}
        className="mt-2 underline underline-offset-2 text-[#213428] disabled:opacity-50">
        Send test notification
      </button>
      {message && <p role="status" className="mt-1 text-[#625143]">{message}</p>}
    </div>
  );
}