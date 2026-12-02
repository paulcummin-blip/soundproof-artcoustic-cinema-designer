import React from "react";

/**
 * AccountAccessLiveSummary — compact live headline summary rendered inside the
 * "Account Access & Credits" card on the Admin Dashboard.
 *
 * Layout:
 *   - Headline figure: total live dealer accounts (most prominent).
 *   - Four compact activity indicators beneath, with green/amber/neutral
 *     highlighting so the admin can immediately see what needs attention.
 *
 * Highlighting:
 *   - Newly activated   → green (positive)
 *   - New accounts       → neutral (informational)
 *   - New incomplete     → amber (needs attention)
 *   - Lost access        → amber (needs attention), shown only when > 0
 *   - New dealer projects → neutral/green
 *
 * The activity indicators link to the Account Access page (and the Commercial
 * Control Centre for projects) so the admin can drill in. Zero-activity
 * figures stay neutral.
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

function Indicator({ value, label, tone, href }) {
  const palette =
    tone === "green"
      ? { bg: BRAND.greenBg, border: BRAND.greenBorder, text: BRAND.greenText }
      : tone === "amber"
      ? { bg: BRAND.amberBg, border: BRAND.amberBorder, text: BRAND.amberText }
      : { bg: BRAND.mutedBg, border: BRAND.mutedBorder, text: BRAND.mutedText };

  const inner = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span style={{ fontSize: 16, fontWeight: 800, color: palette.text, lineHeight: 1 }}>
        {value}
      </span>
      <span style={{ fontSize: 11, fontWeight: 600, color: palette.text, lineHeight: 1.2 }}>
        {label}
      </span>
    </span>
  );

  const style = {
    display: "inline-flex",
    alignItems: "center",
    padding: "5px 10px",
    borderRadius: 8,
    border: `1px solid ${palette.border}`,
    background: palette.bg,
    textDecoration: "none",
    cursor: href ? "pointer" : "default",
  };

  if (href) {
    return <a href={href} style={style} title={label}>{inner}</a>;
  }
  return <span style={style}>{inner}</span>;
}

export default function AccountAccessLiveSummary({ summary, loading, error }) {
  if (loading && !summary) {
    return (
      <div style={{
        padding: "16px 0 0",
        borderTop: `1px solid ${BRAND.border}`,
        marginTop: 14,
        fontSize: 12,
        color: BRAND.subtext,
      }}>
        Loading live summary…
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div style={{
        padding: "16px 0 0",
        borderTop: `1px solid ${BRAND.border}`,
        marginTop: 14,
        fontSize: 12,
        color: "#B23A3A",
      }}>
        Live summary unavailable.
      </div>
    );
  }

  const s = summary || {};
  const live = s.liveDealerAccounts ?? 0;
  const newlyActivated = s.newlyActivated ?? 0;
  const newAccounts = s.newAccounts ?? 0;
  const newIncomplete = s.newIncompleteActivations ?? 0;
  const lostAccess = s.lostActiveAccess ?? 0;
  const newProjects = s.newDealerProjects ?? 0;
  const latestActivity = Array.isArray(s.latestActivity) ? s.latestActivity : [];

  const attention = newIncomplete > 0 || lostAccess > 0;

  return (
    <div style={{
      padding: "16px 0 0",
      borderTop: `1px solid ${BRAND.border}`,
      marginTop: 14,
    }}>
      {/* Headline figure — current live position, independent of the 30-day window */}
      <a
        href="/admin/access"
        style={{ textDecoration: "none", display: "block", marginBottom: 14 }}
      >
        <div style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: BRAND.subtext,
          marginBottom: 2,
        }}>
          Live dealer accounts
        </div>
        <div style={{
          fontSize: 32,
          fontWeight: 800,
          color: attention ? BRAND.amberText : BRAND.greenText,
          lineHeight: 1,
        }}>
          {live}
        </div>
        <div style={{ fontSize: 11, color: BRAND.subtext, marginTop: 3 }}>
          {attention
            ? `${newIncomplete + lostAccess} need attention`
            : "Approved & active with a valid access term"}
        </div>
      </a>

      {/* Activity section label */}
      <div style={{
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: BRAND.accent,
        marginBottom: 8,
      }}>
        Activity — last 30 days
      </div>

      {/* Activity indicators */}
      <div style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 6,
        marginBottom: latestActivity.length > 0 ? 14 : 0,
      }}>
        <Indicator
          value={newlyActivated}
          label={newlyActivated === 1 ? "newly activated" : "newly activated"}
          tone={newlyActivated > 0 ? "green" : "neutral"}
          href={newlyActivated > 0 ? "/admin/access?activity=active" : null}
        />
        <Indicator
          value={newProjects}
          label={newProjects === 1 ? "new dealer project" : "new dealer projects"}
          tone={newProjects > 0 ? "green" : "neutral"}
          href={newProjects > 0 ? "/admin/accounts" : null}
        />
        <Indicator
          value={newAccounts}
          label={newAccounts === 1 ? "new account" : "new accounts"}
          tone={newAccounts > 0 ? "green" : "neutral"}
          href={newAccounts > 0 ? "/admin/access" : null}
        />
        <Indicator
          value={newIncomplete}
          label={newIncomplete === 1 ? "incomplete activation" : "incomplete activations"}
          tone={newIncomplete > 0 ? "amber" : "neutral"}
          href={newIncomplete > 0 ? "/admin/access?activity=not_activated" : null}
        />
        {lostAccess > 0 && (
          <Indicator
            value={lostAccess}
            label={lostAccess === 1 ? "lost access" : "lost access"}
            tone="amber"
            href="/admin/access?status=suspended"
          />
        )}
      </div>

      {/* Latest Activity — five most recent qualifying activities, newest first */}
      {latestActivity.length > 0 && (
        <div style={{ borderTop: `1px solid ${BRAND.border}`, paddingTop: 10 }}>
          <div style={{
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: BRAND.accent,
            marginBottom: 6,
          }}>
            Latest activity
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {latestActivity.map((item, i) => {
              const typeLabel = {
                activation: "Activated",
                new_project: "New project",
                registration: "Registered",
                incomplete: "Incomplete activation",
              }[item.activity_type] || item.activity_type;
              const dateLabel = item.date
                ? new Date(item.date).toLocaleDateString("en-GB", {
                    day: "numeric", month: "short",
                  })
                : "";
              return (
                <div key={i} style={{
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: 11,
                  color: BRAND.subtext,
                  lineHeight: 1.3,
                }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ fontWeight: 600, color: BRAND.text }}>
                      {item.dealer_name || "—"}
                    </span>
                    <span style={{ color: BRAND.mutedText, margin: "0 4px" }}>·</span>
                    <span>{typeLabel}</span>
                    {item.project_name && (
                      <>
                        <span style={{ color: BRAND.mutedText, margin: "0 4px" }}>·</span>
                        <span style={{ fontStyle: "italic" }}>{item.project_name}</span>
                      </>
                    )}
                  </span>
                  <span style={{ flexShrink: 0, color: BRAND.mutedText, fontSize: 10 }}>
                    {dateLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}