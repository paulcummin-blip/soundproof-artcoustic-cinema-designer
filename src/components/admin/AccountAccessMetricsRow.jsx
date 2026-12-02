import React from "react";

/**
 * AccountAccessMetricsRow — four headline metrics for the dealer adoption
 * dashboard. The current live-account total is visually distinguished from
 * the rolling 30-day activity figures.
 *
 * Metrics:
 *   1. Live Dealer Accounts (current position — prominent, green)
 *   2. Newly Activated (30-day)
 *   3. New Dealer Projects (30-day)
 *   4. Incomplete Activations (30-day)
 *
 * Each metric is clickable where practical, linking to a filtered account or
 * project view.
 */

const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  card: "#FFFFFF",
  greenBg: "#EEF4F0",
  greenBorder: "#BBD3C4",
  greenText: "#213428",
  amberBg: "#FAF5EC",
  amberBorder: "#E4D6BE",
  amberText: "#7A5B22",
  mutedBg: "#F5F4F2",
  mutedBorder: "#E2E0DC",
  mutedText: "#625143",
};

function MetricCard({ value, label, sublabel, tone, href, prominent }) {
  const palette =
    tone === "green"
      ? { bg: BRAND.greenBg, border: BRAND.greenBorder, text: BRAND.greenText }
      : tone === "amber"
      ? { bg: BRAND.amberBg, border: BRAND.amberBorder, text: BRAND.amberText }
      : { bg: BRAND.mutedBg, border: BRAND.mutedBorder, text: BRAND.mutedText };

  const cardStyle = {
    display: "block",
    textDecoration: "none",
    background: prominent ? palette.bg : BRAND.card,
    border: `1px solid ${prominent ? palette.border : BRAND.border}`,
    borderRadius: 12,
    padding: prominent ? 20 : 16,
    cursor: href ? "pointer" : "default",
    transition: "box-shadow 0.15s, transform 0.15s",
  };

  const onMouseEnter = (e) => {
    if (!href) return;
    e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.06)";
    e.currentTarget.style.transform = "translateY(-1px)";
  };
  const onMouseLeave = (e) => {
    e.currentTarget.style.boxShadow = "none";
    e.currentTarget.style.transform = "translateY(0)";
  };

  return (
    <a
      href={href || undefined}
      style={cardStyle}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div style={{
        fontSize: prominent ? 10 : 10,
        fontWeight: 700,
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        color: palette.text,
        marginBottom: 6,
      }}>
        {label}
      </div>
      <div style={{
        fontSize: prominent ? 36 : 28,
        fontWeight: 800,
        color: palette.text,
        lineHeight: 1,
      }}>
        {value}
      </div>
      {sublabel && (
        <div style={{
          fontSize: 11,
          color: BRAND.subtext,
          marginTop: 6,
          lineHeight: 1.3,
        }}>
          {sublabel}
        </div>
      )}
    </a>
  );
}

export default function AccountAccessMetricsRow({ summary, loading }) {
  if (loading && !summary) {
    return (
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
        gap: 14,
      }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={{
            background: BRAND.card,
            border: `1px solid ${BRAND.border}`,
            borderRadius: 12,
            padding: 16,
            height: 100,
          }}>
            <div style={{ fontSize: 11, color: BRAND.subtext }}>Loading…</div>
          </div>
        ))}
      </div>
    );
  }

  const s = summary || {};
  const live = s.liveDealerAccounts ?? 0;
  const newlyActivated = s.newlyActivated ?? 0;
  const newProjects = s.newDealerProjects ?? 0;
  const incomplete = s.newIncompleteActivations ?? 0;
  const lostAccess = s.lostActiveAccess ?? 0;

  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
      gap: 14,
    }}>
      <MetricCard
        value={live}
        label="Live Dealer Accounts"
        sublabel="Approved & active with a valid access term"
        tone="green"
        prominent
        href="/admin/access?activity=active"
      />
      <MetricCard
        value={newlyActivated}
        label="Newly Activated"
        sublabel="Last 30 days"
        tone={newlyActivated > 0 ? "green" : "neutral"}
        href={newlyActivated > 0 ? "/admin/access?activity=active" : undefined}
      />
      <MetricCard
        value={newProjects}
        label="New Dealer Projects"
        sublabel="Last 30 days"
        tone={newProjects > 0 ? "green" : "neutral"}
        href="/admin/accounts"
      />
      <MetricCard
        value={incomplete}
        label="Incomplete Activations"
        sublabel={lostAccess > 0 ? `Last 30 days · ${lostAccess} lost access` : "Last 30 days"}
        tone={incomplete > 0 || lostAccess > 0 ? "amber" : "neutral"}
        href={incomplete > 0 ? "/admin/access?activity=not_activated" : undefined}
      />
    </div>
  );
}