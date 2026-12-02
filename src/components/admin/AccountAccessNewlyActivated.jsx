import React from "react";

/**
 * AccountAccessNewlyActivated — recently activated dealers displayed
 * individually with first activation date, genuine project count, most recent
 * project activity, and access expiry. Dealers who have activated but have not
 * yet created their first project are flagged for onboarding.
 *
 * Dealer names link to the account-management drawer.
 */

const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  card: "#FFFFFF",
  green: "#213428",
  greenBg: "#EEF4F0",
  greenBorder: "#BBD3C4",
  amber: "#7A5B22",
  amberBg: "#FAF5EC",
  amberBorder: "#E4D6BE",
  mutedText: "#8B8378",
};

function formatDate(dateStr) {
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

function daysUntil(dateStr) {
  if (!dateStr) return null;
  try {
    const ms = new Date(dateStr).getTime() - Date.now();
    return Math.ceil(ms / (24 * 60 * 60 * 1000));
  } catch {
    return null;
  }
}

export default function AccountAccessNewlyActivated({ newlyActivatedDealers, loading }) {
  if (loading && !newlyActivatedDealers) {
    return (
      <div style={{ padding: 20, color: BRAND.subtext, fontSize: 13 }}>
        Loading activated dealers…
      </div>
    );
  }

  const dealers = Array.isArray(newlyActivatedDealers) ? newlyActivatedDealers : [];

  if (dealers.length === 0) {
    return (
      <div style={{
        padding: "24px 20px",
        textAlign: "center",
        color: BRAND.mutedText,
        fontSize: 13,
      }}>
        No dealers activated in the last 30 days.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {dealers.map((dealer, i) => {
        const noProjects = !dealer.has_first_project;
        const expiryDays = daysUntil(dealer.access_expires_at);
        const expiringSoon = expiryDays !== null && expiryDays <= 14 && expiryDays >= 0;

        return (
          <a
            key={dealer.account_id || i}
            href={`/admin/access?accountId=${dealer.account_id}`}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              padding: "12px 16px",
              borderBottom: i < dealers.length - 1 ? `1px solid ${BRAND.border}` : "none",
              textDecoration: "none",
              transition: "background 0.12s",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#F9F8F6"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <span style={{
                fontSize: 14,
                fontWeight: 700,
                color: BRAND.text,
                lineHeight: 1.2,
              }}>
                {dealer.name || "Unnamed account"}
              </span>
              {noProjects && (
                <span style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "3px 8px",
                  borderRadius: 6,
                  background: BRAND.amberBg,
                  border: `1px solid ${BRAND.amberBorder}`,
                  color: BRAND.amber,
                  fontSize: 10,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}>
                  No projects yet
                </span>
              )}
            </div>
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontSize: 11,
              color: BRAND.subtext,
              flexWrap: "wrap",
            }}>
              <span style={{ color: BRAND.mutedText }}>
                Activated: {formatDate(dealer.first_activated_at)}
              </span>
              <span style={{ color: BRAND.mutedText }}>·</span>
              <span>
                Projects: <strong style={{ color: noProjects ? BRAND.amber : BRAND.green }}>
                  {dealer.project_count ?? 0}
                </strong>
              </span>
              {dealer.latest_project_date && (
                <>
                  <span style={{ color: BRAND.mutedText }}>·</span>
                  <span style={{ color: BRAND.mutedText }}>
                    Latest: {formatDate(dealer.latest_project_date)}
                  </span>
                </>
              )}
            </div>
            <div style={{
              fontSize: 11,
              color: expiringSoon ? BRAND.amber : BRAND.mutedText,
              marginTop: 2,
            }}>
              Access expires: {formatDate(dealer.access_expires_at)}
              {expiringSoon && ` (${expiryDays} days)`}
            </div>
          </a>
        );
      })}
    </div>
  );
}