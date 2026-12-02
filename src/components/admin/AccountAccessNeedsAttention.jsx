import React from "react";

/**
 * AccountAccessNeedsAttention — prominent section identifying individual
 * dealers who may require support. Shows the current unresolved issue for each
 * affected dealer, with evidence-based failure reasons and suggested actions.
 *
 * Issue types:
 *   - failed_activation      (suspended)
 *   - access_renewal         (expired or expiring within 14 days)
 *   - pending_acceptance     (invitation sent, not yet accepted)
 *   - incomplete_activation  (process started, not yet complete)
 *   - identity_mapping       (expired portal identity binding)
 *
 * Unresolved issues remain visible until resolved, regardless of age.
 * Dealer names link to the account-management drawer.
 */

const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  card: "#FFFFFF",
  red: "#B23A3A",
  redBg: "#FDF2F2",
  redBorder: "#F0C8C8",
  amber: "#7A5B22",
  amberBg: "#FAF5EC",
  amberBorder: "#E4D6BE",
  blue: "#2C5AA0",
  blueBg: "#EFF3FA",
  blueBorder: "#C8D6EC",
  mutedText: "#8B8378",
};

const ISSUE_TONES = {
  failed_activation: { bg: BRAND.redBg, border: BRAND.redBorder, text: BRAND.red, label: "Failed activation" },
  access_renewal: { bg: BRAND.amberBg, border: BRAND.amberBorder, text: BRAND.amber, label: "Access renewal" },
  pending_acceptance: { bg: BRAND.blueBg, border: BRAND.blueBorder, text: BRAND.blue, label: "Pending acceptance" },
  incomplete_activation: { bg: BRAND.amberBg, border: BRAND.amberBorder, text: BRAND.amber, label: "Incomplete activation" },
  identity_mapping: { bg: BRAND.mutedText, border: BRAND.border, text: BRAND.subtext, label: "Identity mapping" },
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

export default function AccountAccessNeedsAttention({ needsAttention, loading }) {
  if (loading && !needsAttention) {
    return (
      <div style={{ padding: 20, color: BRAND.subtext, fontSize: 13 }}>
        Loading attention items…
      </div>
    );
  }

  const items = Array.isArray(needsAttention) ? needsAttention : [];

  if (items.length === 0) {
    return (
      <div style={{
        padding: "24px 20px",
        textAlign: "center",
        color: BRAND.mutedText,
        fontSize: 13,
      }}>
        No dealers currently need attention.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {items.map((item, i) => {
        const tone = ISSUE_TONES[item.issue_type] || ISSUE_TONES.incomplete_activation;
        const issueLabel = item.issue_label || tone.label;
        return (
          <a
            key={item.account_id || i}
            href={`/admin/access?accountId=${item.account_id}`}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              padding: "12px 16px",
              borderBottom: i < items.length - 1 ? `1px solid ${BRAND.border}` : "none",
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
                {item.name || "Unnamed account"}
              </span>
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "3px 8px",
                borderRadius: 6,
                background: tone.bg,
                border: `1px solid ${tone.border}`,
                color: tone.text,
                fontSize: 10,
                fontWeight: 700,
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}>
                {issueLabel}
              </span>
            </div>
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 11,
              color: BRAND.subtext,
              flexWrap: "wrap",
            }}>
              <span style={{ color: BRAND.mutedText }}>
                Last activity: {formatDate(item.latest_activity_date)}
              </span>
              {item.failure_reason && (
                <>
                  <span style={{ color: BRAND.mutedText }}>·</span>
                  <span style={{ color: BRAND.red, fontStyle: "italic" }}>
                    {item.failure_reason}
                  </span>
                </>
              )}
            </div>
            {item.suggested_action && (
              <div style={{
                fontSize: 11,
                color: BRAND.subtext,
                marginTop: 2,
              }}>
                <span style={{ fontWeight: 600, color: BRAND.text }}>Next: </span>
                {item.suggested_action}
              </div>
            )}
          </a>
        );
      })}
    </div>
  );
}