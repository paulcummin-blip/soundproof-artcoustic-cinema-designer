import React from "react";

/**
 * AccountAccessActivityFeed — chronological feed of genuine dealer adoption
 * activities. Shows approximately ten recent activities with a link to the
 * complete activity history in the Account Access page.
 *
 * Activity types:
 *   - activation   First Sound Proof activation
 *   - new_project  First or subsequent genuine new projects
 *   - renewal      Access renewal
 *   - incomplete   Failed or incomplete activation
 *   - suspended    Access suspended
 *
 * Excludes internal testing, synthetic accounts, disposable audit projects,
 * and additional versions of existing projects. Includes genuine projects
 * created during unlimited-project promotions.
 *
 * Dealer names link to the account-management drawer.
 */

const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  card: "#FFFFFF",
  green: "#213428",
  amber: "#7A5B22",
  red: "#B23A3A",
  mutedText: "#8B8378",
};

const ACTIVITY_LABELS = {
  activation: { label: "Activated", color: BRAND.green },
  new_project: { label: "New project", color: BRAND.text },
  renewal: { label: "Access renewed", color: BRAND.green },
  incomplete: { label: "Incomplete activation", color: BRAND.amber },
  suspended: { label: "Access suspended", color: BRAND.red },
};

function formatDateTime(dateStr) {
  if (!dateStr) return "—";
  try {
    return new Date(dateStr).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

export default function AccountAccessActivityFeed({ latestActivity, loading }) {
  if (loading && !latestActivity) {
    return (
      <div style={{ padding: 20, color: BRAND.subtext, fontSize: 13 }}>
        Loading activity…
      </div>
    );
  }

  const items = Array.isArray(latestActivity) ? latestActivity : [];

  if (items.length === 0) {
    return (
      <div style={{
        padding: "24px 20px",
        textAlign: "center",
        color: BRAND.mutedText,
        fontSize: 13,
      }}>
        No recent dealer activity.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {items.map((item, i) => {
        const meta = ACTIVITY_LABELS[item.activity_type] || { label: item.activity_type, color: BRAND.subtext };
        const dealerName = item.dealer_name || "—";
        const dealerLink = item.account_id
          ? `/admin/access?accountId=${item.account_id}`
          : null;

        return (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: 10,
              padding: "10px 16px",
              borderBottom: i < items.length - 1 ? `1px solid ${BRAND.border}` : "none",
              fontSize: 12,
              lineHeight: 1.3,
            }}
          >
            <span style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
              {dealerLink ? (
                <a href={dealerLink} style={{
                  fontWeight: 700,
                  color: BRAND.text,
                  textDecoration: "none",
                }}>
                  {dealerName}
                </a>
              ) : (
                <span style={{ fontWeight: 700, color: BRAND.text }}>
                  {dealerName}
                </span>
              )}
              <span style={{ color: BRAND.mutedText }}>·</span>
              <span style={{ color: meta.color, fontWeight: 600 }}>
                {meta.label}
              </span>
              {item.project_name && (
                <>
                  <span style={{ color: BRAND.mutedText }}>·</span>
                  <span style={{ fontStyle: "italic", color: BRAND.subtext }}>
                    {item.project_name}
                  </span>
                </>
              )}
            </span>
            <span style={{
              flexShrink: 0,
              color: BRAND.mutedText,
              fontSize: 11,
            }}>
              {formatDateTime(item.date)}
            </span>
          </div>
        );
      })}
    </div>
  );
}