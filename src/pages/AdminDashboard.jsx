import React, { useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { base44 } from "@/api/base44Client";
import AdminSectionCard from "@/components/admin/AdminSectionCard";
import GptWriterFlagCard from "@/components/admin/GptWriterFlagCard";
import SharePilotFlagCard from "@/components/admin/SharePilotFlagCard";
import AccountAccessDashboard from "@/components/admin/AccountAccessDashboard";
import { useAdminDashboardUnread } from "@/lib/useAdminDashboardUnread";
import { useAccountAccessSummary } from "@/lib/useAccountAccessSummary";

const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  bg: "rgb(248 248 247)",
  card: "#FFFFFF",
  btn: "#1B1A1A",
  btnText: "#FFFFFF",
  accent: "#625143",
};

// Four navigation groups per the sector-based commercial dashboard restructure.
// Commercial Intelligence leads; the remaining tools are grouped by function.

const COMMERCIAL_INTELLIGENCE_CARDS = [
  {
    title: "Commercial & Design Intelligence",
    description: "Consolidated sector overview, project activity, values, room sizes, configurations, product demand, engineering performance and dealer opportunities.",
    status: "Ready",
    count: "7 sections · 4 sector views",
    href: "/admin/design-intelligence",
  },
  {
    title: "Commercial Intelligence (legacy)",
    description: "Sector-based overview, proposal activity, UK commercial outcomes and verified pipeline value.",
    status: "Legacy",
    count: "Sectors · Pipeline · Outcomes",
    href: "/admin/commercial-intelligence",
  },
  {
    title: "Project Intelligence (legacy)",
    description: "Artcoustic product forecast, demand and export. Projects are counted once; design versions are shown as variations.",
    status: "Legacy",
    count: "Projects counted once",
    href: "/admin/project-intelligence",
  },
  {
    title: "Commercial Control Centre",
    description: "Dealer accounts, Professional Projects, turnover and activity.",
    status: "Healthy",
    countKey: "accounts",
    href: "/admin/accounts",
  },
];

const ACCOUNTS_ACCESS_CARDS = [
  {
    title: "Account Access & Credits",
    description: "Dealer access, logins, Sound Proof credits and account diagnostics in one grouped view.",
    status: "Ready",
    count: "Partner / Trade / Richer Sounds",
    href: "/admin/access",
  },
];

const PRODUCTS_ENGINEERING_CARDS = [
  {
    title: "Product Master",
    description: "Product names, availability, Sound Proof roles and retail pricing — the pricing authority.",
    status: "Healthy",
    count: "—",
    href: "/PriceList",
  },
  {
    title: "International Price Lists",
    description: "Import, review and approve retail price lists for distributors and territories outside the United Kingdom.",
    status: "Ready",
    count: "Administrator only",
    href: "/admin/price-lists",
  },
  {
    title: "Local Pricing Requests",
    description: "Requests from distributors and dealers for local prices, with contact details, attachments and status.",
    status: "Ready",
    count: "Administrator only",
    href: "/admin/local-pricing",
  },
  {
    title: "RP22 Speaker Capability",
    description: "Add and manage competitor speakers, read manufacturer specifications with ADI, and compare RP22 P12/P13 capability.",
    status: "Healthy",
    count: "—",
    href: "/SPLCalculator",
  },
  {
    title: "ADI Design Knowledge",
    description: "Why decisions are made, learned from the reasons designers give to ADI's clarification questions. Review, approve, edit, merge or disable.",
    status: "Curated",
    count: "Design intent only",
    href: "/admin/adi-design-knowledge",
  },
  {
    title: "Design Intent Preview",
    description: "Engineering tool. Run the Project Report Design Intent writer against any project and read what it produced. Saves nothing.",
    status: "Read-only",
    count: "No writes",
    href: "/admin/design-intent-preview",
  },
  {
    title: "Speaker Data Library",
    description: "Read-only view and export of the engineering data held for every Artcoustic loudspeaker and subwoofer, with data completeness, conflicts and provenance.",
    status: "Read-only",
    count: "Administrator only",
    href: "/admin/speaker-data-library",
  },
  {
    title: "Measured Datasets",
    description: "Measured polar dataset platform, ingestion wizards and health checks.",
    status: "Healthy",
    count: "—",
    href: "/admin/datasets",
  },
];

const CONTENT_SYSTEM_CARDS = [
  {
    title: "Education Library",
    description: "Upload, publish, replace and remove technical PDF guides shared with all Sound Proof users.",
    status: "Ready",
    count: "PDF library",
    href: "/admin/education",
  },
  {
    title: "Artcoustic Image Library",
    description: "Approved Artcoustic imagery designers can choose for their projects. Client Proposals also fall back on it when a project has no images of its own.",
    status: "Ready",
    count: "Image library",
    href: "/admin/artcoustic-imagery",
  },
  {
    title: "Content Management",
    description: "Publication content — the canonical source for About Sound Proof and client-facing text.",
    status: "Ready",
    count: "1 document",
    href: "/admin/content",
  },
  {
    title: "System Health",
    description: "Live status of core systems and infrastructure.",
    status: "Operational",
    count: "7 systems monitored",
    href: "/admin/system-health",
  },
  {
    title: "RP22 Configuration",
    description: "Compliance parameters and grading thresholds.",
    status: "Healthy",
    count: "—",
    href: "/admin/rp22-config",
  },
  {
    title: "Audit Log",
    description: "Track changes made across the platform.",
    status: "Active",
    count: "—",
    href: "/admin/audit-log",
  },
  {
    title: "Billing",
    description: "Subscription plans and payment configuration.",
    status: "Setup Required",
    count: "—",
    href: "/admin/billing",
  },
  {
    title: "Legacy Licensing",
    description: "Legacy per-user licensing infrastructure. Superseded by the Commercial Control Centre.",
    status: "Setup Required",
    count: "Feature flag OFF",
    href: "/admin/project-licensing",
  },
];

const CARD_GROUPS = [
  { label: "Commercial Intelligence", cards: COMMERCIAL_INTELLIGENCE_CARDS },
  { label: "Accounts & Access", cards: ACCOUNTS_ACCESS_CARDS },
  { label: "Products & Engineering", cards: PRODUCTS_ENGINEERING_CARDS },
  { label: "Content & System", cards: CONTENT_SYSTEM_CARDS },
];

export default function AdminDashboard() {
  const { user, isLoadingAuth } = useAuth();
  const isAdmin = user?.role === "admin";

  const [accountCount, setAccountCount] = useState(null);
  const { counts: unreadCounts } = useAdminDashboardUnread(isAdmin);
  const { summary: accessSummary, loading: accessSummaryLoading, error: accessSummaryError } =
    useAccountAccessSummary(isAdmin);

  // Map unread counts to the three target card titles.
  const unreadForCard = (title) => {
    if (title === "System Health") {
      const c = unreadCounts.systemHealth;
      if (c.loading || c.count === 0) return undefined;
      return { count: c.count, label: c.count === 1 ? "new incident" : "new incidents", tone: "error" };
    }
    if (title === "Account Access & Credits") {
      const c = unreadCounts.accountAccess;
      if (c.loading || c.count === 0) return undefined;
      return { count: c.count, label: c.count === 1 ? "new event" : "new events", tone: "activity" };
    }
    if (title === "Commercial Control Centre") {
      const c = unreadCounts.commercialControl;
      if (c.loading || c.count === 0) return undefined;
      return { count: c.count, label: c.count === 1 ? "new project" : "new projects", tone: "activity" };
    }
    return undefined;
  };

  useEffect(() => {
    if (!isAdmin) return;
    let mounted = true;
    (async () => {
      try {
        const accounts = await base44.entities.Account.list("-created_date", 500);
        if (mounted) setAccountCount((accounts || []).length);
      } catch {
        if (mounted) setAccountCount(null);
      }
    })();
    return () => { mounted = false; };
  }, [isAdmin]);

  if (isLoadingAuth) {
    return <div style={{ padding: 48, textAlign: "center", color: BRAND.subtext }}>Checking access…</div>;
  }

  if (!isAdmin) {
    return (
      <div style={{
        padding: 48, textAlign: "center", color: BRAND.subtext,
        display: "flex", flexDirection: "column", alignItems: "center", gap: 12,
      }}>
        <div style={{ fontSize: 32 }}>🔒</div>
        <div style={{ fontSize: 18, fontWeight: 700, color: BRAND.text }}>Access Denied</div>
        <div style={{ fontSize: 14 }}>This page is restricted to admin users.</div>
        <a href="/Projects" style={{
          marginTop: 8, padding: "10px 20px", borderRadius: 10,
          background: BRAND.btn, color: BRAND.btnText,
          fontSize: 14, textDecoration: "none",
        }}>Go to Projects</a>
      </div>
    );
  }

  const accountCountLabel = accountCount !== null
    ? `${accountCount} account${accountCount !== 1 ? "s" : ""}`
    : "—";

  // Commercial Intelligence top row — four equally sized panels.
  const renderCommercialGrid = (list) => (
    <div style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
      gap: 18,
    }}>
      {list.map(({ countKey, ...card }) => (
        <AdminSectionCard
          key={card.title}
          {...card}
          unread={unreadForCard(card.title)}
        />
      ))}
    </div>
  );

  // Accounts & Access — full-width expanded dealer adoption dashboard.
  const renderAccountsAccessSection = () => (
    <div>
      <AccountAccessDashboard
        summary={accessSummary}
        loading={accessSummaryLoading}
        error={accessSummaryError}
      />
      <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
        <a href="/admin/access" style={{
          fontSize: 13,
          fontWeight: 700,
          color: "#213428",
          textDecoration: "none",
        }}>
          Manage Account Access →
        </a>
      </div>
    </div>
  );

  const renderGroup = (group) => {
    if (group.label === "Accounts & Access") {
      return (
        <div key={group.label} style={{ marginBottom: 30 }}>
          <h2 style={{
            margin: "0 0 12px",
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: BRAND.accent,
          }}>
            {group.label}
          </h2>
          {renderAccountsAccessSection()}
        </div>
      );
    }

    if (group.label === "Commercial Intelligence") {
      const cards = group.cards.map((card) => ({
        ...card,
        count: card.countKey === "accounts" ? accountCountLabel : card.count,
      }));
      return (
        <div key={group.label} style={{ marginBottom: 30 }}>
          <h2 style={{
            margin: "0 0 12px",
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: BRAND.accent,
          }}>
            {group.label}
          </h2>
          {renderCommercialGrid(cards)}
        </div>
      );
    }

    const cards = group.cards.map((card) => ({
      ...card,
      count: card.countKey === "accounts" ? accountCountLabel : card.count,
    }));
    return (
      <div key={group.label} style={{ marginBottom: 30 }}>
        <h2 style={{
          margin: "0 0 12px",
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: BRAND.accent,
        }}>
          {group.label}
        </h2>
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          gap: 18,
        }}>
          {cards.map(({ countKey, ...card }) => (
            <AdminSectionCard
              key={card.title}
              {...card}
              unread={unreadForCard(card.title)}
            />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div style={{ padding: 24, background: BRAND.bg, minHeight: "100vh", color: BRAND.text }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 26, color: BRAND.text }}>Admin Dashboard</h1>
          <div style={{ fontSize: 13, color: BRAND.subtext, marginTop: 4 }}>
            System-wide administration and configuration
          </div>
        </div>
        <div style={{
          padding: "6px 14px", borderRadius: 999,
          background: "#213428", color: "#fff",
          fontSize: 12, fontWeight: 700, letterSpacing: "0.04em",
        }}>
          ADMIN
        </div>
      </div>

      {CARD_GROUPS.map((group) => renderGroup(group))}

      <div style={{ marginTop: 30 }}>
        <h2 style={{
          margin: "0 0 12px",
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: BRAND.accent,
        }}>
          Controlled tools
        </h2>
        <GptWriterFlagCard />
        <div style={{ marginTop: 18 }}>
          <SharePilotFlagCard />
        </div>
      </div>
    </div>
  );
}