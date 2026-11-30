import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { CheckCircle2, Apple, Monitor, MonitorDown } from "lucide-react";
import { useInstallPrompt, detectInstallPlatform } from "./useInstallPrompt";

const BRAND_GREEN = "#213428";
const BRAND_TAN = "#625143";
const BRAND_MUTED = "#8B8378";
const BRAND_LINE = "#ECEAE5";

function StepList({ steps }) {
  return (
    <ol className="space-y-1.5 mt-2">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-2.5" style={{ fontSize: 13, color: "#3E4349", lineHeight: 1.5 }}>
          <span
            style={{
              flexShrink: 0,
              width: 18,
              height: 18,
              borderRadius: 999,
              background: BRAND_GREEN,
              color: "#FFFFFF",
              fontSize: 10,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginTop: 1,
            }}
          >
            {i + 1}
          </span>
          <span style={{ flex: 1 }}>{step}</span>
        </li>
      ))}
    </ol>
  );
}

function PlatformSection({ title, icon: Icon, steps, highlighted }) {
  return (
    <div
      className="rounded-md p-3.5"
      style={{
        border: `1px solid ${highlighted ? BRAND_GREEN : BRAND_LINE}`,
        background: highlighted ? "#F6F3EE" : "#FFFFFF",
      }}
    >
      <div className="flex items-center gap-2">
        <Icon className="w-4 h-4" style={{ color: highlighted ? BRAND_GREEN : BRAND_TAN }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: BRAND_GREEN, fontFamily: "Didact Gothic, sans-serif" }}>
          {title}
        </span>
      </div>
      <StepList steps={steps} />
    </div>
  );
}

export default function InstallSoundProofDialog({ open, onOpenChange }) {
  const { installEvent, isStandalone, promptInstall } = useInstallPrompt();
  const [platform] = React.useState(() => detectInstallPlatform());
  const [installing, setInstalling] = React.useState(false);

  const handleInstall = async () => {
    setInstalling(true);
    try {
      await promptInstall();
    } finally {
      setInstalling(false);
    }
  };

  const macSteps = [
    "Open Sound Proof in Safari.",
    "Select File → Add to Dock.",
    "Name the application Sound Proof and select Add.",
  ];
  const windowsSteps = [
    "Open Sound Proof in Microsoft Edge or Google Chrome.",
    "Use the browser's Install app or Install page as app option.",
    "Pin Sound Proof to your taskbar or desktop.",
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" style={{ fontFamily: "Didact Gothic, sans-serif" }}>
        <DialogHeader>
          <DialogTitle
            style={{
              fontFamily: "Didact Gothic, sans-serif",
              color: BRAND_GREEN,
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            Sound Proof on your desktop
          </DialogTitle>
          <DialogDescription style={{ color: BRAND_TAN, fontSize: 14, lineHeight: 1.5 }}>
            Access Sound Proof directly from your desktop, Dock or taskbar, in its own dedicated application window.
          </DialogDescription>
        </DialogHeader>

        {isStandalone ? (
          <div
            className="flex items-start gap-3 rounded-md p-4"
            style={{ border: `1px solid ${BRAND_LINE}`, background: "#F6F3EE" }}
          >
            <CheckCircle2 className="w-5 h-5" style={{ color: BRAND_GREEN, marginTop: 1 }} />
            <div>
              <div style={{ color: BRAND_GREEN, fontWeight: 700, fontSize: 14 }}>Already installed</div>
              <p style={{ color: BRAND_TAN, fontSize: 13, marginTop: 2, lineHeight: 1.5 }}>
                Sound Proof is running as a standalone application on this device. Your projects are always up to date.
              </p>
            </div>
          </div>
        ) : installEvent ? (
          <div>
            <button
              type="button"
              onClick={handleInstall}
              disabled={installing}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-semibold transition-colors disabled:opacity-60"
              style={{ background: BRAND_GREEN, color: "#FFFFFF" }}
            >
              <MonitorDown className="w-4 h-4" />
              {installing ? "Installing…" : "Install Sound Proof"}
            </button>
            <p style={{ color: BRAND_MUTED, fontSize: 12, marginTop: 8, lineHeight: 1.5 }}>
              Sound Proof will open in its own window and can be pinned to your Dock or taskbar.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <PlatformSection title="Mac" icon={Apple} steps={macSteps} highlighted={platform === "mac"} />
            <PlatformSection title="Windows" icon={Monitor} steps={windowsSteps} highlighted={platform === "windows"} />
          </div>
        )}

        <div className="pt-3" style={{ borderTop: `1px solid ${BRAND_LINE}` }}>
          <p style={{ color: BRAND_GREEN, fontSize: 12, fontWeight: 600, textAlign: "center" }}>
            Same account. Same projects. Always up to date.
          </p>
          <p style={{ color: BRAND_MUTED, fontSize: 11, textAlign: "center", marginTop: 2 }}>
            An internet connection is required.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}