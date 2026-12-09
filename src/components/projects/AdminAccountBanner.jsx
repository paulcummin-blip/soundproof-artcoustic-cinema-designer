import React, { useState } from "react";
import {
  OWNERSHIP_HEADER,
  ownershipTitleStyle,
  ownershipSubtitleStyle,
} from "@/components/projects/ownershipHeaderStyle";

const SELECTED_BG = "#213428"; // Artcoustic brand green
const SELECTED_TEXT = "#FFFFFF";
const SELECTED_SUBTEXT = "#D9E2DC";

/**
 * AdminAccountBanner — the account-ownership header shown at the top of a
 * project card, visible only to administrators. It uses the same header styling
 * as the Artcoustic recipient's Projects page (DealerOriginBanner): muted green
 * for dealer-owned projects, warm neutral for internally owned projects.
 *
 * Resolution uses the existing project→account ownership relationship:
 *   - No account_id → admin-owned → "ADI / Admin" (internal)
 *   - Internal account type → that account's name (internal)
 *   - account_id resolved to an Account record → that account's business name
 *   - account_id present but Account record not resolved → "Account unknown"
 *
 * It never infers ownership from project names, clients or the viewing user,
 * and it never shows a sharing indicator: sharing is shown only by
 * DealerOriginBanner from an actual grant. It changes no ownership,
 * permissions or visibility — it is display only.
 *
 * Master Admin only: when `interactive` is true the banner becomes a clickable
 * toggle that filters the Projects page to the clicked account. Ordinary
 * admins always see the static, non-interactive header.
 */
export default function AdminAccountBanner({
  accountId = null,
  account = null,
  interactive = false,
  selected = false,
  onClick = null,
  // Master-Admin-only: full name of the individual who created the project,
  // resolved from the project's created_by_id. null/empty for historic
  // projects without verified creator attribution — the header then shows the
  // account name alone, never a substituted name.
  createdByName = null,
}) {
  const [hovered, setHovered] = useState(false);

  const hasAccountId = Boolean(accountId && String(accountId).trim());
  const accountName = account?.name || null;
  const accountType = String(account?.account_type || "").toLowerCase();
  const isInternal = !hasAccountId || accountType === "internal" || accountType === "admin";

  let label;
  if (!hasAccountId) {
    label = "ADI / Admin";
  } else if (accountName) {
    label = accountName;
  } else {
    label = "Account unknown";
  }

  const creator = interactive && createdByName && String(createdByName).trim()
    ? String(createdByName).trim()
    : null;
  const subtitle = creator
    ? `Created by ${creator}`
    : isInternal ? "Internal project" : "Originating dealer";

  const background = isInternal ? OWNERSHIP_HEADER.internalBg : OWNERSHIP_HEADER.dealerBg;

  const content = (isSelected) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...ownershipTitleStyle, ...(isSelected ? { color: SELECTED_TEXT } : {}) }}>
        {label}
      </div>
      <div style={{ ...ownershipSubtitleStyle, ...(isSelected ? { color: SELECTED_SUBTEXT } : {}) }}>
        {subtitle}
      </div>
    </div>
  );

  const baseStyle = {
    padding: OWNERSHIP_HEADER.padding,
    background,
    borderBottom: `1px solid ${OWNERSHIP_HEADER.border}`,
    lineHeight: 1.35,
  };

  if (interactive && typeof onClick === "function") {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        title={selected ? "Show all accounts" : "Show only this account's projects"}
        aria-pressed={selected}
        style={{
          ...baseStyle,
          ...(selected
            ? { background: SELECTED_BG, borderBottom: `1px solid ${SELECTED_BG}` }
            : {}),
          width: "100%",
          border: "none",
          borderBottom: `1px solid ${selected ? SELECTED_BG : OWNERSHIP_HEADER.border}`,
          textAlign: "left",
          cursor: "pointer",
          filter: hovered && !selected ? "brightness(0.97)" : "none",
          transition: "background 0.15s ease, filter 0.15s ease",
        }}
      >
        {content(selected)}
      </button>
    );
  }

  return (
    <div style={baseStyle} title={`Account ownership: ${label}`}>
      {content(false)}
    </div>
  );
}