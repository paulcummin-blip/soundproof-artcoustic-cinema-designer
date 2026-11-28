import React, { useState } from "react";
import { Clock3, FolderPlus, LogIn } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/CollapsiblePanel";

// Compact activity timestamp: "Today, 18:12" for today, else "28 Nov, 18:12".
function activityWhen(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return `Today, ${time}`;
  const day = date.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  return `${day}, ${time}`;
}

const DAY_MS = 86400000;

function ActivityRow({ audit, resolveName }) {
  const isProject = audit.action === "PROJECT_CREATED";
  const isLogin = audit.action === "USER_LOGIN_RECORDED";
  const details = audit.details || {};
  const creatorName = isProject
    ? (details.creator_name || resolveName(audit.target_email) || audit.target_email || "Unknown user")
    : (resolveName(audit.target_email) || audit.target_email || "Unknown user");

  if (isProject) {
    return (
      <div className="flex items-start gap-3 px-1 py-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EDF3EF] text-[#213428]">
          <FolderPlus className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#213428]">New project started</div>
          <div className="truncate text-sm font-semibold text-[#1B1A1A]">{creatorName}</div>
          <div className="truncate text-sm text-[#3E4349]">
            {details.project_name || "Untitled project"}
            {details.client_name ? ` — ${details.client_name}` : ""}
          </div>
        </div>
        <div className="shrink-0 text-xs text-[#625143]">{activityWhen(audit.occurred_at)}</div>
      </div>
    );
  }

  if (isLogin) {
    return (
      <div className="flex items-start gap-3 px-1 py-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F1EE] text-[#625143]">
          <LogIn className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-[#1B1A1A]">{creatorName}</div>
          <div className="text-sm text-[#3E4349]">Logged in</div>
        </div>
        <div className="shrink-0 text-xs text-[#625143]">{activityWhen(audit.occurred_at)}</div>
      </div>
    );
  }

  const label = String(audit.action || "").replaceAll("_", " ").toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <div className="flex items-start gap-3 px-1 py-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F1EE] text-[#625143]">
        <Clock3 className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-[#1B1A1A]">{creatorName}</div>
        <div className="text-sm text-[#3E4349]">
          {label}
          {audit.actor_email && audit.actor_email !== audit.target_email
            ? ` by ${resolveName(audit.actor_email) || audit.actor_email}` : ""}
        </div>
      </div>
      <div className="shrink-0 text-xs text-[#625143]">{activityWhen(audit.occurred_at)}</div>
    </div>
  );
}

function ActivityBucket({ title, audits, resolveName, defaultOpen = false, onFirstOpen }) {
  const [open, setOpen] = useState(defaultOpen);
  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next && onFirstOpen) onFirstOpen();
  };
  return (
    <CollapsiblePanel
      title={`${title} · ${audits.length}`}
      icon={<Clock3 className="h-4 w-4 text-[#625143]" />}
      isOpen={open}
      onToggle={handleToggle}
    >
      {audits.length === 0 ? (
        <div className="py-3 text-sm text-[#3E4349]">No activity in this period.</div>
      ) : (
        <div className="divide-y divide-[#E7E5E1]">
          {audits.map((audit) => (
            <ActivityRow key={audit.id} audit={audit} resolveName={resolveName} />
          ))}
        </div>
      )}
    </CollapsiblePanel>
  );
}

/**
 * Collapsible account-user activity panel with three non-overlapping date
 * ranges: Last 7 days (0–7), Last month (8–30), Last year (31+). Defaults: the
 * main panel and the 7-day section are expanded; last month and last year are
 * collapsed. Activity older than the initial fetch is loaded on demand when
 * "Last year" is first expanded. Reused by both the dealer Users & Permissions
 * page and the Master Admin account-detail view (both render AccountUsersPanel),
 * so the layout is identical in both.
 */
export default function AccountActivityPanel({ audits = [], resolveName, hasMore = false, onLoadOlder }) {
  const [loadedOlder, setLoadedOlder] = useState(false);

  const now = Date.now();
  const seven = [];
  const thirty = [];
  const year = [];
  for (const audit of audits) {
    const t = Date.parse(audit?.occurred_at || "");
    if (!Number.isFinite(t)) continue;
    const ageDays = (now - t) / DAY_MS;
    if (ageDays <= 7) seven.push(audit);
    else if (ageDays <= 30) thirty.push(audit);
    else year.push(audit);
  }
  const newestFirst = (a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at);
  seven.sort(newestFirst);
  thirty.sort(newestFirst);
  year.sort(newestFirst);

  const handleYearOpen = () => {
    if (hasMore && !loadedOlder && typeof onLoadOlder === "function") {
      setLoadedOlder(true);
      onLoadOlder();
    }
  };

  return (
    <CollapsiblePanel
      title="Recent account-user activity"
      icon={<Clock3 className="h-4 w-4 text-[#625143]" />}
      defaultOpen={true}
      headerBg="#F1F0EE"
    >
      <div className="mt-1 space-y-3">
        <ActivityBucket title="Last 7 days" audits={seven} resolveName={resolveName} defaultOpen={true} />
        <ActivityBucket title="Last month" audits={thirty} resolveName={resolveName} defaultOpen={false} />
        <ActivityBucket title="Last year" audits={year} resolveName={resolveName} defaultOpen={false} onFirstOpen={handleYearOpen} />
      </div>
    </CollapsiblePanel>
  );
}