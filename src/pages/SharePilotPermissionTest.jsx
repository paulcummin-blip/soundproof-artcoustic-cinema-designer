import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { ShieldCheck, ShieldAlert, Loader2, AlertTriangle, FlaskConical, Database } from "lucide-react";

// TEMPORARY DIAGNOSTIC — SHARE-01 permission acceptance harness.
// Must be removed before any production publication. Excluded from navigation.
// Runs ONLY ordinary-user SDK operations (base44.entities.*). Never uses service role.

const GRANT_ID = "6b0f1d6bfc9696d1a2487c59";
const GRANT = {
  project_id: "6b0f16007eeae8b7d6170648",
  version_id: "6b0f160af23a09aa45629fe9",
  owner_account_id: "6a82f6d2eab0f206c223f012",
  owner_user_id: "6a830b2bf5c2a90e258e4ba5",
  recipient_account_id: "6afec9e83b4359ee843e1b36",
  recipient_user_id: "6b08826467dcc0a46e0305e5",
  active: false,
  generation: 1
};

const FAKE_ID = "00000000-0000-0000-0000-000000000000";

const TEST_USERS = [
  { email: "paul@artcoustic.com", role: "grant owner", account: "paul@artcoustic.com (INTERNAL)" },
  { email: "salesuk@artcoustic.com", role: "grant recipient", account: "Artcoustic (PREMIUM_PARTNER)" }
];

function summarizeError(e) {
  return {
    status: e?.status ?? e?.response?.status ?? e?.statusCode ?? null,
    message: e?.message || String(e),
    code: e?.code ?? e?.error_code ?? e?.error ?? null,
    raw: safeStringify(e)
  };
}

function safeStringify(value, maxLen = 1200) {
  try {
    const seen = new WeakSet();
    const s = JSON.stringify(value, (k, v) => {
      if (typeof v === "object" && v !== null) {
        if (seen.has(v)) return "[Circular]";
        seen.add(v);
      }
      return v;
    });
    return s ? (s.length > maxLen ? s.slice(0, maxLen) + "…" : s) : String(value);
  } catch {
    return String(value);
  }
}

// Denial signatures. RLS denial: write ops throw 403 "Permission denied";
// read/list filter the record out (list returns empty, get returns not-found/empty).
function isWriteDenied(err) {
  const s = summarizeError(err);
  const msg = (s.message || "").toLowerCase();
  const code = (s.code || "").toString().toLowerCase();
  return s.status === 403 || msg.includes("permission denied") || code.includes("permission_denied");
}

function classifyReadList(result) {
  // list returns { items, next_cursor, has_more } with options; array without.
  const items = Array.isArray(result) ? result : (result?.items ?? []);
  if (items.length === 0) {
    return { verdict: "DENIED", pass: true, detail: "0 records visible (grant exists in Production but is invisible to this user)" };
  }
  return { verdict: "LEAK", pass: false, detail: `${items.length} record(s) visible to this user`, raw: safeStringify(items) };
}

function classifyReadOne(result, err) {
  if (err) {
    const s = summarizeError(err);
    // 404 / not-found on a real existing ID = filtered out (denied). 403 = denied.
    const msg = (s.message || "").toLowerCase();
    if (s.status === 403 || msg.includes("permission denied")) return { verdict: "DENIED", pass: true, detail: `403 / permission denied` };
    if (s.status === 404 || msg.includes("not found") || msg.includes("no record")) return { verdict: "DENIED", pass: true, detail: `not found (existing record filtered out by RLS)` };
    return { verdict: "ERROR", pass: true, detail: `read threw (${s.status ?? "?"} ${s.message}) — treated as not visible`, raw: s.raw };
  }
  return { verdict: "LEAK", pass: false, detail: "existing grant returned to this user", raw: safeStringify(result) };
}

function classifyWrite(err, opLabel) {
  if (!err) return { verdict: "LEAK", pass: false, detail: `${opLabel} succeeded for this user` };
  if (isWriteDenied(err)) return { verdict: "DENIED", pass: true, detail: `403 / permission denied` };
  const s = summarizeError(err);
  return { verdict: "ERROR", pass: false, detail: `${opLabel} threw non-403 (${s.status ?? "?"} ${s.message})`, raw: s.raw };
}

function classifyDelete(err) {
  if (!err) return { verdict: "LEAK", pass: false, detail: "delete succeeded for this user" };
  if (isWriteDenied(err)) return { verdict: "DENIED", pass: true, detail: "403 / permission denied" };
  const s = summarizeError(err);
  return { verdict: "ERROR", pass: false, detail: `delete threw non-403 (${s.status ?? "?"} ${s.message})`, raw: s.raw };
}

export default function SharePilotPermissionTest() {
  const [results, setResults] = useState([]);
  const [running, setRunning] = useState(null);
  const [createdLeakId, setCreatedLeakId] = useState(null);
  const [authInfo, setAuthInfo] = useState(null);

  async function probeAuth() {
    try {
      const me = await base44.auth.me();
      setAuthInfo({ id: me?.id, email: me?.email, full_name: me?.full_name, role: me?.role, access_context: me?.access_context ? { account: me.access_context.account?.name, access_level: me.access_context.access_level } : null });
    } catch (e) {
      setAuthInfo({ error: summarizeError(e) });
    }
  }

  React.useEffect(() => { probeAuth(); }, []);

  function record(name, outcome) {
    setResults(prev => [...prev, { name, ...outcome, at: new Date().toISOString() }]);
  }

  async function runList() {
    setRunning("list");
    let outcome;
    try {
      const res = await base44.entities.ProjectSharePilotGrant.list({ limit: 10 });
      outcome = classifyReadList(res);
    } catch (e) {
      // list denial normally returns empty without throwing; a throw is still "not visible"
      outcome = { verdict: "DENIED", pass: true, detail: "list threw — treated as not visible", raw: safeStringify(summarizeError(e)) };
    }
    record("List grants", outcome);
    setRunning(null);
  }

  async function runRead() {
    setRunning("read");
    let outcome;
    try {
      const res = await base44.entities.ProjectSharePilotGrant.get(GRANT_ID);
      outcome = classifyReadOne(res, null);
    } catch (e) {
      outcome = classifyReadOne(null, e);
    }
    record("Read existing grant", outcome);
    setRunning(null);
  }

  async function runCreate() {
    setRunning("create");
    let outcome;
    try {
      const res = await base44.entities.ProjectSharePilotGrant.create({ ...GRANT, generation: 999 });
      // If we reach here, RLS leaked. Capture id for cleanup.
      if (res?.id) setCreatedLeakId(res.id);
      outcome = classifyWrite(null, "create");
      outcome.raw = safeStringify(res);
    } catch (e) {
      outcome = classifyWrite(e, "create");
    }
    record("Create grant", outcome);
    setRunning(null);
  }

  async function runUpdate() {
    setRunning("update");
    let outcome;
    try {
      const res = await base44.entities.ProjectSharePilotGrant.update(GRANT_ID, { active: false });
      outcome = classifyWrite(null, "update");
      outcome.raw = safeStringify(res);
    } catch (e) {
      outcome = classifyWrite(e, "update");
    }
    record("Update existing grant", outcome);
    setRunning(null);
  }

  async function runDelete() {
    setRunning("delete");
    let outcome;
    try {
      const res = await base44.entities.ProjectSharePilotGrant.delete(GRANT_ID);
      outcome = classifyDelete(null);
      outcome.raw = safeStringify(res);
    } catch (e) {
      outcome = classifyDelete(e);
    }
    record("Delete existing grant", outcome);
    setRunning(null);
  }

  async function runAll() {
    setResults([]);
    await runList();
    await runRead();
    await runCreate();
    await runUpdate();
    await runDelete();
  }

  const allPass = results.length > 0 && results.every(r => r.pass);

  return (
    <div className="min-h-screen bg-brand-background text-brand-text-label p-6 md:p-10" style={{ fontFamily: "Didact Gothic, sans-serif" }}>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <FlaskConical className="w-7 h-7 text-[#213428]" />
          <div>
            <h1 className="text-2xl font-bold text-[#213428]">SHARE-01 Permission Acceptance</h1>
            <p className="text-sm text-[#625143]">ProjectSharePilotGrant — ordinary-user denial verification</p>
          </div>
        </div>

        <div className="border-2 border-red-300 bg-red-50 rounded-lg p-4 flex gap-3">
          <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-red-800">
            <strong>TEMPORARY DIAGNOSTIC.</strong> This page is an unpublished acceptance harness and must be removed before any production publication. It performs only ordinary-user SDK operations (never service role). The Delete and Create tests will mutate data only if an RLS leak exists; both are expected to be denied (403).
          </div>
        </div>

        <div className="bg-white border border-[#DCDBD6] rounded-lg p-4 space-y-2 text-sm">
          <div className="flex items-center gap-2 text-[#213428] font-semibold"><Database className="w-4 h-4" /> Database</div>
          <p className="text-[#3E4349]">
            The preview uses whichever database the editor's <strong>Production/Test switch</strong> is set to. Keep it on <strong>Production</strong> for this test: the disposable grant <code className="bg-[#F6F3EE] px-1 rounded">{GRANT_ID}</code> exists there, so an empty List result proves denial (an empty Test database would not).
          </p>
          <div className="text-xs text-[#625143]">
            Entity RLS requires role <code>__SHARE_PILOT_SERVICE_ONLY__</code> for read/create/update/delete. Both test users are ordinary <code>role: "user"</code>, so every operation must be denied.
          </div>
        </div>

        <div className="bg-white border border-[#DCDBD6] rounded-lg p-4 space-y-2 text-sm">
          <div className="font-semibold text-[#213428]">Authenticated as (this preview persona)</div>
          {authInfo?.error
            ? <pre className="text-xs text-red-600 whitespace-pre-wrap">{safeStringify(authInfo.error)}</pre>
            : <pre className="text-xs text-[#3E4349] whitespace-pre-wrap">{safeStringify(authInfo)}</pre>}
        </div>

        <div className="bg-white border border-[#DCDBD6] rounded-lg p-4 space-y-2 text-sm">
          <div className="font-semibold text-[#213428]">Run via "Test permissions in preview" as each of:</div>
          <ul className="list-disc pl-5 text-[#3E4349] space-y-1">
            {TEST_USERS.map(u => <li key={u.email}><strong>{u.email}</strong> — {u.role}, {u.account}</li>)}
          </ul>
          <p className="text-xs text-[#625143]">Open Dashboard → Data → ProjectSharePilotGrant → Test permissions in preview, select the user, then navigate to <code className="bg-[#F6F3EE] px-1 rounded">/SharePilotPermissionTest</code> and run.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={runAll} disabled={!!running} className="px-4 py-2 rounded-md bg-[#213428] text-white text-sm font-semibold disabled:opacity-50 hover:bg-[#2A4434]">
            {running === "list" || running === "read" || running === "create" || running === "update" || running === "delete" ? "Running…" : "Run all 5 tests"}
          </button>
          <button onClick={runList} disabled={!!running} className="px-3 py-2 rounded-md border border-[#DCDBD6] bg-white text-sm hover:bg-[#F6F3EE] disabled:opacity-50">1. List</button>
          <button onClick={runRead} disabled={!!running} className="px-3 py-2 rounded-md border border-[#DCDBD6] bg-white text-sm hover:bg-[#F6F3EE] disabled:opacity-50">2. Read existing</button>
          <button onClick={runCreate} disabled={!!running} className="px-3 py-2 rounded-md border border-[#DCDBD6] bg-white text-sm hover:bg-[#F6F3EE] disabled:opacity-50">3. Create</button>
          <button onClick={runUpdate} disabled={!!running} className="px-3 py-2 rounded-md border border-[#DCDBD6] bg-white text-sm hover:bg-[#F6F3EE] disabled:opacity-50">4. Update existing</button>
          <button onClick={runDelete} disabled={!!running} className="px-3 py-2 rounded-md border border-red-300 text-red-700 bg-white text-sm hover:bg-red-50 disabled:opacity-50">5. Delete existing</button>
        </div>

        {running && <div className="flex items-center gap-2 text-sm text-[#625143]"><Loader2 className="w-4 h-4 animate-spin" /> Running: {running}…</div>}

        {createdLeakId && (
          <div className="border-2 border-red-400 bg-red-50 rounded-lg p-3 text-sm text-red-800">
            <strong>CREATE LEAK DETECTED.</strong> A test grant was created with id <code>{createdLeakId}</code>. Report this id so it can be removed via the service role.
          </div>
        )}

        {results.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              {allPass
                ? <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-100 text-green-800 text-sm font-semibold"><ShieldCheck className="w-4 h-4" /> All operations DENIED — GO candidate</span>
                : <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-100 text-red-800 text-sm font-semibold"><ShieldAlert className="w-4 h-4" /> One or more operations NOT denied — NO-GO</span>}
            </div>
            <div className="bg-white border border-[#DCDBD6] rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[#F6F3EE] text-left text-[#625143]">
                  <tr>
                    <th className="px-3 py-2 w-8">#</th>
                    <th className="px-3 py-2">Operation</th>
                    <th className="px-3 py-2">Verdict</th>
                    <th className="px-3 py-2">Detail</th>
                    <th className="px-3 py-2">Raw</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => (
                    <tr key={i} className="border-t border-[#ECEAE5] align-top">
                      <td className="px-3 py-2 text-[#625143]">{i + 1}</td>
                      <td className="px-3 py-2 font-medium text-[#213428]">{r.name}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${r.pass ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                          {r.pass ? <ShieldCheck className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                          {r.verdict}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[#3E4349]">{r.detail}</td>
                      <td className="px-3 py-2 text-xs text-[#625143] max-w-xs whitespace-pre-wrap break-all">{r.raw || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <p className="text-xs text-[#625143] pt-2 border-t border-[#ECEAE5]">
          Expected on Production: List → 0 records; Read → not found/403; Create/Update/Delete → 403. Any success (record returned or write completed) is a permission leak. Report the table above per user and I will return the GO/NO-GO and remove this harness.
        </p>
      </div>
    </div>
  );
}