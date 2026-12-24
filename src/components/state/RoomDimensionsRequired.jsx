// RoomDimensionsRequired.jsx
// --------------------------------
// BRIEF-02. A project created before its room was measured stores only the
// measurements that are actually known. Before the design opens, the dealer
// supplies the rest. Nothing in the designer, no placement, bass calculation or
// optimisation, ever runs on a substituted sample room.

import React from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import LengthField from "@/components/units/LengthField";
import MeasurementUnitSelector from "@/components/units/MeasurementUnitSelector";
import { effectiveMeasurementUnit, getLastUsedMeasurementUnit, useMeasurementPreferenceVersion } from "@/components/state/measurementPreferenceStore";
import { invalidateProjectRead } from "@/components/state/projectReadCache";
import { setProjectIdentity } from "@/components/state/projectHydrationStore";

const FIELDS = [
  ["room_length", "Length"],
  ["room_width", "Width"],
  ["room_height", "Height"],
];
const valid = (v) => Number.isFinite(Number(v)) && Number(v) > 0;

export default function RoomDimensionsRequired({ projectId, projectName }) {
  const [values, setValues] = React.useState(null);
  const [metricUnit, setUnit] = React.useState(() => getLastUsedMeasurementUnit());
  useMeasurementPreferenceVersion();
  const unit = effectiveMeasurementUnit(metricUnit);
  // A valid final field can still have focus when Save is pressed.
  // Keep its draft separate until blur or an explicit save.
  const [draft, setDraft] = React.useState(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  const save = React.useCallback(async (next) => {
    setSaving(true);
    setError("");
    try {
      await base44.entities.Project.update(projectId, {
        room_length: Number(next.room_length),
        room_width: Number(next.room_width),
        room_height: Number(next.room_height),
        room_dimensions_pending: false,
        room_dimensions_edited: true,
      });
      invalidateProjectRead(projectId);
      setProjectIdentity(projectId, { roomDimensionsPending: false });
    } catch {
      setError("The dimensions could not be saved. Check your connection and try again.");
      setSaving(false);
    }
  }, [projectId]);

  React.useEffect(() => {
    let live = true;
    base44.entities.Project.get(projectId).then((p) => {
      if (!live) return;
      const stored = Object.fromEntries(FIELDS.map(([k]) => [k, valid(p?.[k]) ? Number(p[k]) : null]));
      setValues(stored);
      // Dimensions were completed elsewhere (for example in Edit Project): nothing to ask.
      if (FIELDS.every(([k]) => stored[k] !== null)) save(stored);
    }).catch(() => live && setError("The project could not be read. Please try again."));
    return () => { live = false; };
  }, [projectId, save]);

  const next = draft && values ? { ...values, [draft.key]: draft.metres } : values;
  const complete = next && FIELDS.every(([k]) => valid(next[k]));

  return (
    <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#F5F4F0" }}>
      <div style={{ width: "100%", maxWidth: 560, background: "#FFFFFF", border: "1px solid #E6E4DD", borderRadius: 10, padding: "28px 32px" }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: "#1B1A1A" }}>Room dimensions needed</div>
        <p style={{ fontSize: 13, color: "#625143", marginTop: 8, lineHeight: 1.5 }}>
          Enter the finished internal dimensions of the room to begin your cinema design.
        </p>
        {values && (
          <div style={{ marginTop: 18 }}>
            <div className="flex justify-end mb-2"><MeasurementUnitSelector value={unit} onChange={setUnit} /></div>
            <div className="grid grid-cols-3 gap-3">
              {FIELDS.map(([key, label]) => (
                <div key={key}>
                  <Label className="text-[#3E4349]">{label} ({unit})</Label>
                  <LengthField
                    valueM={values[key]}
                    unit={unit}
                    disabled={saving}
                    onDraftM={(metres) => setDraft(metres === undefined ? null : { key, metres })}
                    onCommitM={(m) => setValues((v) => ({ ...v, [key]: m }))}
                    className="bg-white border-[#DCDBD6] text-[#1B1A1A]"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
        {error && <p role="alert" style={{ marginTop: 12, fontSize: 13, color: "#8b4025" }}>{error}</p>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
          <Link to="/Projects" style={{ padding: "8px 16px", borderRadius: 6, border: "1px solid #DCDBD6", color: "#213428", fontSize: 13, fontWeight: 600, textDecoration: "none" }}>
            Return to Projects
          </Link>
          <Button type="button" disabled={!complete || saving} onClick={() => save(next)} style={{ backgroundColor: "#213428", color: "#FFFFFF" }}>
            {saving ? "Saving…" : "Save and open design"}
          </Button>
        </div>
      </div>
    </div>
  );
}