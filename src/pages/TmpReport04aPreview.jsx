import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import ProjectReportSystemOverview from "@/components/report/projectReport/ProjectReportSystemOverview";
import { buildProductsSelected, layoutVisibilityFilter } from "@/components/report/reportProductsSelected";

// TEMPORARY REPORT-04A visual-approval harness. Read-only. Deleted after approval.
const levelOf = (n) => (n == null ? null : String(n));

export default function TmpReport04aPreview() {
  const projectId = new URLSearchParams(window.location.search).get("projectId");
  const [state, setState] = useState(null);

  useEffect(() => {
    (async () => {
      const project = await base44.entities.Project.get(projectId);
      const versions = await base44.entities.ProjectVersion.filter({ project_id: projectId });
      const version = (versions.items || versions)[0];
      const caches = await base44.entities.ProjectAnalysisCache.filter({ project_id: projectId });
      const cache = (caches.items || caches)[0];
      const pub = cache.engineering_publications[version.published_fingerprint];
      const summary = { ...pub.engineering_summary, parameter_index: pub.parameter_index };
      const ds = version.design_state || {};
      const snap = pub.report_snapshot || {};
      const productsSelected = buildProductsSelected({
        placedSpeakers: snap.placedSpeakers || [],
        frontSubsCfg: ds.front_subs_cfg || project.front_subs_cfg,
        rearSubsCfg: ds.rear_subs_cfg || project.rear_subs_cfg,
        subwooferInstances: ds.subwooferInstances || project.subwooferInstances || [],
        acousticTreatmentEnabled: ds.acoustic_treatment_enabled ?? project.acoustic_treatment_enabled,
        selectedAbfuserQty: ds.selected_abfuser_qty ?? project.selected_abfuser_qty,
        isVisible: layoutVisibilityFilter(ds.dolby_config || project.dolby_config, ds.seven_bed_layout_type),
      });
      const byRow = new Map();
      (summary.viewing?.per_seat || []).forEach((seat) => {
        const key = seat.row ?? 1;
        const row = byRow.get(key) || { rowIndex: key, label: `Row ${key}`, seats: [] };
        row.seats.push({ angleDeg: seat.horizontal_angle_deg, level: levelOf(seat.rp23_level) });
        byRow.set(key, row);
      });
      setState({ project, summary, productsSelected, rows: [...byRow.values()] });
    })().catch((e) => setState({ error: String(e?.message || e) }));
  }, [projectId]);

  if (!state) return <p className="p-6">Loading</p>;
  if (state.error) return <p className="p-6">{state.error}</p>;
  const props = {
    projectDetails: state.project,
    productsSelected: state.productsSelected,
    engineeringSummary: state.summary,
    rows: state.rows,
    systemFormat: null,
  };
  return (
    <div className="p-6 bg-neutral-200 min-h-screen">
      <div className="text-xs mb-2">A4 print width (186mm content, 271mm page)</div>
      <div id="print-frame" style={{ width: "186mm", height: "271mm", background: "#fff", padding: "6mm 0 0", overflow: "hidden", outline: "1px solid #c00" }}>
        <ProjectReportSystemOverview {...props} print />
      </div>
      <div className="text-xs mt-6 mb-2">Screen</div>
      <div style={{ width: 760, background: "#fff", padding: 24 }}>
        <ProjectReportSystemOverview {...props} />
      </div>
    </div>
  );
}