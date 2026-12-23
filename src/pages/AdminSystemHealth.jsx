import {recentEngineeringChecks} from '@/components/engineering/versionedEngineeringAuthority';
import SaveReliabilitySection from '@/components/admin/system-health/SaveReliabilitySection';
import AccessJourneySection from '@/components/admin/system-health/AccessJourneySection';
import OccurrenceHistory from '@/components/admin/system-health/OccurrenceHistory';
import { frontendBuildId } from '@/components/systemHealth/clientExperienceMonitor';
import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { base44 } from "@/api/base44Client";
import { getDatasetPlatformStats } from "@/components/admin/datasets/datasetManagerHelpers";
import { getProductStats } from "@/components/admin/system-health/productDatasetStats";
import { assessDealerRun } from "@/lib/commercial/dealerSyncAssessment";
import StatSection from "@/components/admin/system-health/StatSection";
import ExportTimingSection from "@/components/admin/system-health/ExportTimingSection";
import IncidentsSection from "@/components/admin/system-health/IncidentsSection";
import GuardianSection from "@/components/admin/system-health/guardian/GuardianSection";
import AlertRecipientSettings from "@/components/admin/system-health/AlertRecipientSettings";
import { markSectionSeen } from "@/lib/adminDashboardUnread";

const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  bg: "rgb(248 248 247)",
  card: "#FFFFFF",
  btn: "#1B1A1A",
  btnText: "#FFFFFF",
};

const STATUS_COLORS = {
  healthy: "#213428",
  connected: "#213428",
  operational: "#213428",
  not_connected: "#625143",
  unknown: "#625143",
  offline: "#B23A3A",
};

function StatusPill({ value }) {
  const key = (value || "").toLowerCase().replace(/\s+/g, "_");
  const color = STATUS_COLORS[key] || BRAND.subtext;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      padding: "4px 10px", borderRadius: 999,
      border: `1px solid ${BRAND.border}`,
      background: BRAND.card, fontSize: 12, fontWeight: 600, color,
    }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
      {value}
    </span>
  );
}

function HealthRow({ label, value, status, last }) {
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "2fr 2fr 1fr 1.5fr",
      padding: "14px 16px", alignItems: "center",
      borderBottom: `1px solid ${BRAND.border}`,
    }}>
      <div style={{ fontWeight: 600, fontSize: 14, color: BRAND.text }}>{label}</div>
      <div style={{ fontSize: 13, color: BRAND.subtext }}>{value}</div>
      <div><StatusPill value={status} /></div>
      <div style={{ fontSize: 12, color: BRAND.subtext }}>{last}</div>
    </div>
  );
}

function DealerSyncHealth() {
  const [history,setHistory]=useState(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{
      try {
        const rows=await base44.entities.TurnoverRewardSyncRun.filter({dry_run:false},'-started_at',90);
        if(active){ setHistory(rows); setError(false); }
      } catch { if(active)setError(true); }
    };
    refresh();
    const timer=setInterval(refresh,300000);
    return ()=>{active=false;clearInterval(timer)};
  },[]);
  const format=value=>value?new Date(value).toLocaleString('en-GB',{timeZone:'Europe/London',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'No success recorded';
  const STATE_LABEL={CURRENT:'Current',RUNNING:'Running',AWAITING_FIRST_RUN:'Awaiting first import',NO_CURRENT_YEAR_RUN:'No import yet this year',FAILED:'Failed',INCOMPLETE:'Incomplete',OVERDUE:'Overdue'};
  const STATE_TONE={CURRENT:'text-green-800',RUNNING:'text-stone-600',AWAITING_FIRST_RUN:'text-stone-600',NO_CURRENT_YEAR_RUN:'text-amber-700'};
  return <section className="rounded-xl border bg-white p-5 text-sm">
    <h2 className="font-semibold text-base">Dealer turnover and project credits</h2>
    <p className="mt-1 mb-4 text-gray-600">Portal import at 02:00 and Sound Proof sync at 03:00 UK time. A failed or incomplete run, or 48 hours without a successful update, triggers a System Health error. Each stream is judged against the current UK trading year.</p>
    {error?<p role="alert">Unable to verify dealer updates. Check the run history.</p>:!history?<p>Checking updates…</p>:
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {['partner','trade','richer_sounds'].map(key=>{
          const a=assessDealerRun(key,history,Date.now());
          const withYear=(value,year)=>value?format(value)+(year&&year!==a.tradingYear?' (trading year '+year+')':''):format(null);
          return <div key={key} className="rounded-lg border p-3 bg-stone-50">
            <div className="flex justify-between font-semibold mb-2"><span>{a.label} · {a.tradingYear}</span><span className={STATE_TONE[a.state]||'text-red-700'}>{STATE_LABEL[a.state]}</span></div>
            <div>Last verified import · {withYear(a.lastImportAt,a.importYear)}</div>
            <div>Last complete sync · {withYear(a.lastSyncAt,a.syncYear)}</div>
            <div>Credit reconciliation · {a.reconciliation}</div>
            {a.matched!=null&&<div>{a.matched} of {a.received} accounts matched</div>}
            {a.failureReason&&<p className="mt-2 text-red-800 break-words">{a.failureReason}</p>}
          </div>
        })}
      </div>}
  </section>;
}

export default function AdminSystemHealth() {
  const { user, isLoadingAuth } = useAuth();
  const isAdmin = user?.role === "admin";

  const [userCount, setUserCount] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    let mounted = true;
    (async () => {
      try {
        const users = await base44.entities.User.list();
        if (mounted) setUserCount((users || []).length);
      } catch {
        if (mounted) setUserCount(null);
      }
    })();
    return () => { mounted = false; };
  }, [isAdmin]);

  const datasetStats = useMemo(() => getDatasetPlatformStats(), []);
  const productStats = useMemo(() => getProductStats(), []);

  // Mark System Health as seen for the current admin once the page has loaded.
  // This updates only the current admin's own last-seen timestamp; it never
  // alters incident records or incident status.
  useEffect(() => {
    if (!isAdmin) return;
    markSectionSeen("system_health").catch(() => {});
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

  const rows = [
    { label: "Users", value: userCount !== null ? `${userCount} registered` : "—", status: "Healthy", last: "Just now" },
    { label: "Database", value: "Base44 entity store", status: "Connected", last: "—" },
    { label: "GitHub Sync", value: "Not configured", status: "Not Connected", last: "—" },
    { label: "Last Build", value: frontendBuildId || "Build identity unavailable", status: frontendBuildId ? "Running frontend" : "Unknown", last: "—" },
    { label: "Storage", value: "Placeholder — usage not tracked yet", status: "Healthy", last: "—" },
  ];

  return (
    <div style={{ padding: 24, background: BRAND.bg, minHeight: "100vh", color: BRAND.text }}>
      <div style={{ marginBottom: 20 }}>
        <a href="/admin" style={{ fontSize: 13, color: BRAND.subtext, textDecoration: "none" }}>
          ← Back to Admin Dashboard
        </a>
      </div>

      <div style={{ marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 26, color: BRAND.text }}>System Health</h1>
        <div style={{ fontSize: 13, color: BRAND.subtext, marginTop: 4 }}>
          Live status of core systems (placeholder data where noted)
        </div>
      </div>

      <GuardianSection />

      <StatSection
        title="Measured Dataset Platform"
        stats={[
          { label: "Datasets discovered", value: datasetStats.discovered },
          { label: "Datasets ready", value: datasetStats.ready },
          { label: "Datasets with warnings", value: datasetStats.warnings },
          { label: "Datasets with errors", value: datasetStats.errors },
        ]}
      />

      <StatSection
        title="Products"
        stats={[
          { label: "Registered products", value: productStats.registered },
          { label: "Products linked to measured datasets", value: productStats.linked },
        ]}
      />

      <DealerSyncHealth />
      <AccessJourneySection />
      <SaveReliabilitySection />
      <details className="my-4 text-sm">
        <summary>Engineering checks in this tab</summary>
        <p>Recent interruptions and evidence differences, newest first. Times in UTC.</p>
        {recentEngineeringChecks().map((e,i)=><p key={i}>{new Date(e.at).toISOString()} · {e.stage} · {e.result}
          {e.status ? ' · HTTP '+e.status : ''}{e.upstream ? ' · upstream '+e.upstream : ''}
          {e.recovered ? ' · automatic read recovered' : ''}</p>)}
      </details>
      <OccurrenceHistory />
      <IncidentsSection />

      <AlertRecipientSettings />

      <ExportTimingSection />

      <div style={{
        background: BRAND.card, border: `1px solid ${BRAND.border}`,
        borderRadius: 12, overflow: "hidden",
      }}>
        <div style={{
          display: "grid", gridTemplateColumns: "2fr 2fr 1fr 1.5fr",
          padding: "10px 16px", background: "rgb(244 243 241)",
          borderBottom: `1px solid ${BRAND.border}`,
          fontSize: 10, fontWeight: 700, color: BRAND.subtext,
          letterSpacing: "0.06em", textTransform: "uppercase",
        }}>
          <div>System</div>
          <div>Detail</div>
          <div>Status</div>
          <div>Last Checked</div>
        </div>
        {rows.map((row) => <HealthRow key={row.label} {...row} />)}
      </div>
    </div>
  );
}