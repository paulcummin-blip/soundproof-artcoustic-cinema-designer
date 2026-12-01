import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";

const BRAND = {
  text: "#1B1A1A",
  subtext: "#3E4349",
  border: "#DCDBD6",
  card: "#FFFFFF",
  btn: "#1B1A1A",
  btnText: "#FFFFFF",
  warning: "#B23A3A",
};

/**
 * SharePilotFlagCard
 * ------------------
 * The master-admin control for the SHARE-01 restricted project-sharing pilot
 * master switch. The flag lives in SystemConfig, defaults OFF, and is read and
 * written only through manageSharePilotFlag — this card shows the state the
 * server resolved and submits a change; it never decides anything itself.
 *
 * The pilot's immutable participant, account, project, version and
 * grant-generation restrictions are enforced by the handler and are not
 * affected by this switch, which is an additional gate only.
 */
export default function SharePilotFlagCard() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const response = await base44.functions.invoke("manageSharePilotFlag", {});
        const data = response?.data || {};
        if (!mounted) return;
        if (data.error) setError(data.error);
        else setState(data);
      } catch (readError) {
        if (mounted) setError(readError?.response?.data?.error || readError?.message || "The pilot flag could not be read.");
      }
    })();
    return () => { mounted = false; };
  }, []);

  const save = async (enabled) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const response = await base44.functions.invoke("manageSharePilotFlag", { action: "set", enabled });
      const data = response?.data || {};
      if (data.error) {
        setError(data.error);
        return;
      }
      setState(data);
      setNotice(enabled
        ? "The SHARE-01 pilot is switched on. Only the existing authorised participants may use it."
        : "The SHARE-01 pilot is switched off. All pilot requests are denied without republication.");
    } catch (saveError) {
      setError(saveError?.response?.data?.error || saveError?.message || "The change could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const enabled = state?.enabled === true;

  return (
    <div style={{
      background: BRAND.card,
      border: `1px solid ${BRAND.border}`,
      borderRadius: 12,
      padding: 18,
      maxWidth: 720,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: BRAND.text }}>
          SHARE-01 project-sharing pilot
        </div>
        <span style={{
          padding: "4px 10px", borderRadius: 999, border: `1px solid ${BRAND.border}`,
          fontSize: 11, fontWeight: 700, color: enabled ? "#213428" : BRAND.subtext, whiteSpace: "nowrap",
        }}>
          {state === null ? "Reading…" : enabled ? "ON" : "OFF"}
        </span>
      </div>

      <div style={{ fontSize: 13, color: BRAND.subtext, marginTop: 6, lineHeight: 1.5 }}>
        When off, every pilot request is denied before any participant, account, project or version check
        runs. When on, only the two existing authorised participants may use the pilot, subject to all
        existing restrictions. Switching back to off denies all subsequent requests immediately, without
        republishing.
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16 }}>
        <button
          type="button"
          disabled={busy || enabled}
          onClick={() => save(true)}
          style={{
            padding: "9px 16px", borderRadius: 8, border: "none",
            background: BRAND.btn, color: BRAND.btnText, fontSize: 13, fontWeight: 600,
            cursor: busy || enabled ? "default" : "pointer", opacity: busy || enabled ? 0.6 : 1,
          }}
        >
          Switch on
        </button>
        <button
          type="button"
          disabled={busy || !enabled}
          onClick={() => save(false)}
          style={{
            padding: "9px 16px", borderRadius: 8,
            background: "#FFFFFF", color: BRAND.text, border: `1px solid ${BRAND.border}`,
            fontSize: 13, fontWeight: 600, cursor: busy || !enabled ? "default" : "pointer", opacity: busy || !enabled ? 0.6 : 1,
          }}
        >
          Switch off
        </button>
        {state?.updated_by && (
          <span style={{ fontSize: 11, color: BRAND.subtext }}>
            Last changed by {state.updated_by}
          </span>
        )}
      </div>

      {notice && <div style={{ marginTop: 10, fontSize: 13, color: "#213428" }}>{notice}</div>}
      {error && <div style={{ marginTop: 10, fontSize: 13, color: BRAND.warning }}>{error}</div>}
    </div>
  );
}