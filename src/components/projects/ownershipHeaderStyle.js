// Shared project-card ownership header styling.
// One source for the header look used by DealerOriginBanner (Paul's page) and
// AdminAccountBanner (administrator page). Display only.

export const OWNERSHIP_HEADER = {
  dealerBg: "#E8EDE8", // muted green: dealer-owned project
  internalBg: "#F3EFE9", // warm neutral: internally owned project
  border: "#E2DED7",
  padding: "10px 22px",
  accent: "#213428",
  subtext: "#625143",
};

export const ownershipTitleStyle = {
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: OWNERSHIP_HEADER.accent,
  fontFamily: "Didact Gothic, sans-serif",
};

export const ownershipSubtitleStyle = {
  fontSize: 11,
  color: OWNERSHIP_HEADER.subtext,
  marginTop: 2,
};