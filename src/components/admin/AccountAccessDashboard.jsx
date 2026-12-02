import React from "react";
import AccountAccessMetricsRow from "./AccountAccessMetricsRow";
import AccountAccessNeedsAttention from "./AccountAccessNeedsAttention";
import AccountAccessNewlyActivated from "./AccountAccessNewlyActivated";
import AccountAccessActivityFeed from "./AccountAccessActivityFeed";

/**
 * AccountAccessDashboard — full-width dealer adoption and support dashboard
 * for the Admin Dashboard's Accounts & Access section. Replaces the compact
 * AccountAccessLiveSummary with an expanded view containing:
 *
 *   1. Headline metrics (4 equally sized cards)
 *   2. Needs Attention (dealers requiring support)
 *   3. Newly Activated Dealers (individual dealer details)
 *   4. Latest Dealer Activity (chronological feed)
 *
 * Layout: metrics span full width at the top, then Needs Attention and Newly
 * Activated sit side-by-side on desktop (stacked on mobile), with the Activity
 * Feed spanning the full width beneath. Responsive — no horizontal scrolling.
 */

const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  card: "#FFFFFF",
  accent: "#625143",
  bg: "#F9F8F6",
};

function SectionHeader({ title, count, viewAllHref }) {
  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      padding: "14px 16px 10px",
      borderBottom: `1px solid ${BRAND.border}`,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <h3 style={{
          margin: 0,
          fontSize: 13,
          fontWeight: 700,
          color: BRAND.text,
        }}>
          {title}
        </h3>
        {count !== undefined && count > 0 && (
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            padding: "2px 7px",
            borderRadius: 999,
            background: BRAND.bg,
            border: `1px solid ${BRAND.border}`,
            color: BRAND.subtext,
            fontSize: 10,
            fontWeight: 700,
          }}>
            {count}
          </span>
        )}
      </div>
      {viewAllHref && (
        <a href={viewAllHref} style={{
          fontSize: 11,
          fontWeight: 600,
          color: BRAND.accent,
          textDecoration: "none",
        }}>
          View all →
        </a>
      )}
    </div>
  );
}

function Panel({ children, style }) {
  return (
    <div style={{
      background: BRAND.card,
      border: `1px solid ${BRAND.border}`,
      borderRadius: 12,
      overflow: "hidden",
      ...style,
    }}>
      {children}
    </div>
  );
}

export default function AccountAccessDashboard({ summary, loading, error }) {
  if (error && !summary) {
    return (
      <Panel style={{ padding: 24, color: "#B23A3A", fontSize: 13 }}>
        Dealer adoption dashboard unavailable: {error}
      </Panel>
    );
  }

  const s = summary || {};
  const needsAttention = Array.isArray(s.needsAttention) ? s.needsAttention : [];
  const newlyActivatedDealers = Array.isArray(s.newlyActivatedDealers) ? s.newlyActivatedDealers : [];
  const latestActivity = Array.isArray(s.latestActivity) ? s.latestActivity : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Headline metrics — full width */}
      <AccountAccessMetricsRow summary={summary} loading={loading} />

      {/* Needs Attention + Newly Activated — side by side on desktop */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
        gap: 16,
      }}>
        <Panel>
          <SectionHeader
            title="Needs Attention"
            count={needsAttention.length}
            viewAllHref="/admin/access"
          />
          <AccountAccessNeedsAttention
            needsAttention={needsAttention}
            loading={loading}
          />
        </Panel>

        <Panel>
          <SectionHeader
            title="Newly Activated Dealers"
            count={newlyActivatedDealers.length}
            viewAllHref="/admin/access?activity=active"
          />
          <AccountAccessNewlyActivated
            newlyActivatedDealers={newlyActivatedDealers}
            loading={loading}
          />
        </Panel>
      </div>

      {/* Latest Dealer Activity — full width */}
      <Panel>
        <SectionHeader
          title="Latest Dealer Activity"
          count={latestActivity.length}
          viewAllHref="/admin/access"
        />
        <AccountAccessActivityFeed
          latestActivity={latestActivity}
          loading={loading}
        />
      </Panel>
    </div>
  );
}