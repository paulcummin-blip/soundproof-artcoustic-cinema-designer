import { useEffect, useState } from "react";

// Detects the host platform so the install dialog can highlight the relevant
// browser instructions. Falls back to "other" when navigator is unavailable.
export function detectInstallPlatform() {
  if (typeof navigator === "undefined") return "other";
  const platform = navigator.platform || "";
  const ua = navigator.userAgent || "";
  if (/Mac|iPhone|iPad|iPod/i.test(platform) || /Mac OS X/i.test(ua)) return "mac";
  if (/Win/i.test(platform) || /Windows/i.test(ua)) return "windows";
  return "other";
}

// Captures the Chromium beforeinstallprompt event (when the browser offers one)
// and reports whether the app is already running in standalone display mode.
// No service worker, no offline caching — this only observes browser signals.
export function useInstallPrompt() {
  const [installEvent, setInstallEvent] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia("(display-mode: standalone)");
    const update = () => {
      setIsStandalone(mql.matches || window.navigator.standalone === true);
    };
    update();
    if (mql.addEventListener) {
      mql.addEventListener("change", update);
    } else if (mql.addListener) {
      mql.addListener(update);
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallEvent(e);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    return () => {
      if (mql.removeEventListener) {
        mql.removeEventListener("change", update);
      } else if (mql.removeListener) {
        mql.removeListener(update);
      }
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  const promptInstall = async () => {
    if (!installEvent) return null;
    installEvent.prompt();
    const choice = await installEvent.userChoice;
    setInstallEvent(null);
    return choice;
  };

  return { installEvent, isStandalone, promptInstall };
}