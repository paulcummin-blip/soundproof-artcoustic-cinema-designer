import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";

// Discreet Sign out at the bottom of the sidebar. Uses the existing auth
// logout (SDK logout clears the token and the server session cookie, which
// covers both native and SSO sign-ins) and returns to the Sound Proof entry
// point. Saved projects and local unsaved-design recovery data are not cleared.
export default function SidebarSignOut() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = React.useState(false);

  const handleSignOut = () => {
    if (busy) return;
    setBusy(true);
    const finish = () => {
      // Only the "which project is open" pointer is cleared, so the next
      // account never starts on the previous account's project.
      try { window.localStorage.removeItem("activeProjectId"); } catch {}
      logout(true, `${window.location.origin}/`);
    };
    if (/^\/RoomDesigner\/?$/i.test(location.pathname)) {
      // Leave the designer inside the app first so its save/release cleanup runs.
      navigate("/Projects");
      window.setTimeout(finish, 500);
    } else {
      finish();
    }
  };

  return (
    <div className="border-t border-brand-border px-3 py-2 shrink-0">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={busy}
        className="group flex w-full items-center gap-3 px-3 py-2 rounded-md text-sm border border-transparent text-brand-text-muted transition-colors hover:bg-white hover:border-[#D9D5CE] hover:text-brand-text-label disabled:opacity-60"
      >
        <LogOut className="w-4 h-4 text-brand-text-muted group-hover:text-brand-text-label" strokeWidth={1.75} />
        <span style={{ fontFamily: "Didact Gothic, sans-serif" }}>Sign out</span>
      </button>
    </div>
  );
}