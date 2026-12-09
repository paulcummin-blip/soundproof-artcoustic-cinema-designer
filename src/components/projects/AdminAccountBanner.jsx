import React, { useState } from "react";

// Brand tokens — kept local so this component is self-contained and can be
// imported anywhere without a dependency on the page's BRAND object.
const ACCENT = "#213428";
const BORDER = "#E2DED7";
const SELECTED_BG = "#213428"; // Artcoustic brand green
const SELECTED_TEXT = "#FFFFFF";
const HOVER_BG = "#F3EFE9";

/**
 * AdminAccountBanner — a subtle account-ownership label shown at the top of
 * a project card, visible only to administrators.
 *
 * Resolution uses the existing project→account ownership relationship:
 *   - No account_id → admin-owned → "ADI / Admin"
 *   - account_id resolved to an Account record → that account's business name
 *   - account_id present but Account record not resolved → "Account unknown"
 *
 * It never infers ownership from project names, clients or the viewing user.
 * It changes no ownership, permissions or visibility — it is display only.
 *
 * Master Admin only: when `interactive` is true the banner becomes a clickable
 * toggle that filters the Projects page to the clicked account. Ordinary
 * admins and dealers always see the static, non-interactive label.
 */
export default function AdminAccountBanner({
  accountId = null,
  account = null,
  interactive = false,
  selected = false,
  onClick = null,
  // Master-Admin-only: full name of the individual who created the project,
  // resolved from the project's created_by_id. null/empty for historic
  // projects without verified creator attribution — the banner then shows
  // the account name alone, never a substituted name.
  createdByName = null,
}) {
  // Hover state is declared at the top level so the Rules of Hooks hold even
  // though only the interactive (Master Admin) branch uses it.
  const [hovered, setHovered] = useState(false);

  const hasAccountId = Boolean(accountId && String(accountId).trim());
  const accountName = account?.name || null;

  let label;
  if (!hasAccountId) {
    label = "ADI / Admin";
  } else if (accountName) {
    label = accountName;
  } else {
    label = "Account unknown";
  }

  // Shared typography/dimensions — identical to the static banner so the
  // interactive treatment never changes the card's layout.
  const baseStyle = {
    fontSize: 10,
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    padding: "10px 22px",
    lineHeight: 1.4,
  };

  // Master-Admin-only creator attribution line. Shown only when interactive
  // (Master Admin) and a verified creator name exists. Historic projects
  // without creator attribution show the account name alone.
  const showCreatorLine = interactive && Boolean(createdByName && String(createdByName).trim());
  const creatorLine = showCreatorLine ? (
    <span
      style={{
        display: "block",
        marginTop: 2,
        fontSize: 10,
        fontWeight: 500,
        letterSpacing: "0.02em",
        textTransform: "none",
        color: "#625143",
        lineHeight: 1.3,
      }}
    >
      Created by {createdByName}
    </span>
  ) : null;

  if (interactive && typeof onClick === "function") {
    const selectedStyle = selected
      ? {
          background: SELECTED_BG,
          color: SELECTED_TEXT,
          borderBottom: `1px solid ${SELECTED_BG}`,
        }
      : { color: ACCENT };
    const hoverBg = hovered && !selected ? { background: HOVER_BG } : {};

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
          ...selectedStyle,
          ...hoverBg,
          width: "100%",
          border: "none",
          borderBottom: selected
            ? `1px solid ${SELECTED_BG}`
            : `1px solid ${BORDER}`,
          textAlign: "left",
          cursor: "pointer",
          transition: "background 0.15s ease, color 0.15s ease",
        }}
      >
        {label}
        {creatorLine}
      </button>
    );
  }

  return (
    <div
      style={{
        ...baseStyle,
        color: ACCENT,
        borderBottom: `1px solid ${BORDER}`,
      }}
      title={`Account ownership: ${label}`}
    >
      {label}
      {creatorLine}
    </div>
  );
}