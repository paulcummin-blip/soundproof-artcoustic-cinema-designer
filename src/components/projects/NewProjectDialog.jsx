import { ProjectBrief } from '@/components/projects/ClientBrief';
import React, { useState, useEffect, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Project } from "@/entities/Project";
import { base44 } from "@/api/base44Client";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import CreateProjectStatusPanel from "@/components/projects/CreateProjectStatusPanel";
import { useProjectStatuses } from "@/components/projects/useProjectStatuses";
import { normalizeStatusId } from "@/components/projects/statusDefaults";
import {
  buildProjectEditPayload,
  refreshProjectIdentityAfterEdit,
} from "@/components/projects/projectEditSync";
import LengthField from "@/components/units/LengthField";
import MeasurementUnitSelector from "@/components/units/MeasurementUnitSelector";
import { normaliseMeasurementUnit } from "@/components/utils/measurementUnits";
import {
  getLastUsedMeasurementUnit,
  rememberMeasurementUnitForNewProjects,
  hydrateProjectMeasurementUnit,
  setProjectMeasurementUnit,
} from "@/components/state/measurementPreferenceStore";

// Form dimensions are held as metre strings (canonical); the unit is display only.
const toMetres = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

export const dolbyConfigs = [
  { value: "5.1", label: "5.1 Surround — P2 - L1" },
  { value: "7.1", label: "7.1 Surround — P2 - L1" },
  { value: "5.1.2", label: "5.1.2 Atmos — P2 - L1" },
  { value: "5.1.4", label: "5.1.4 Atmos — P2 - L1" },
  { value: "5.1.6", label: "5.1.6 Atmos — P2 - L2" },
  { value: "7.1.2", label: "7.1.2 Atmos — P2 - L1" },
  { value: "7.1.4", label: "7.1.4 Atmos — P2 - L2" },
  { value: "7.1.6", label: "7.1.6 Atmos — P2 - L2" },
  { value: "9.1.2", label: "9.1.2 Atmos — P2 - L2" },
  { value: "9.1.4", label: "9.1.4 Atmos — P2 - L2" },
  { value: "9.1.6", label: "9.1.6 Atmos — P2 - L4" },
];

export const splOptions = [
  { value: "99",  label: "99 dB — P12 - L1 Minimum" },
  { value: "102", label: "102 dB — P12 - L2 Minimum" },
  { value: "105", label: "105 dB — P12 - L3 Minimum" },
  { value: "108", label: "108 dB — P12 - L4 Minimum" },
  { value: "102", label: "102 dB — P12 - L1 Recommended" },
  { value: "105", label: "105 dB — P12 - L2 Recommended" },
  { value: "108", label: "108 dB — P12 - L3 Recommended" },
  { value: "111", label: "111 dB — P12 - L4 Recommended" },
];

const EMPTY_FORM = {
  name: "",
  client_name: "",
  project_reference: "",
  project_status: "prospective",
  room_length: "",
  room_width: "",
  room_height: "",
  dolby_config: "",
  target_spl: 105,
  amplifier_power: "",
  notes: ""
};

function readPendingCreation(key) {
  const raw = sessionStorage.getItem(key);
  if (raw === null) return null;
  const payload = JSON.parse(raw);
  if (!payload?.request_id || typeof payload.name !== 'string') throw new Error('Invalid pending creation');
  return payload;
}

// editProject: if provided, modal is in edit mode
export default function NewProjectDialog({ open, onOpenChange, onProjectCreated, editProject, onProjectUpdated, onMeasurementUnitChanged }) {
  const isEditMode = !!editProject;
  const [initialBrief,stageBrief]=useState(null);
  const [briefDirty,setBriefDirty]=useState(false);
  useEffect(()=>{stageBrief(null);setBriefDirty(false);},[open,editProject?.id]);
  const { user } = useAuth();
  const { activeStatuses } = useProjectStatuses();

  const [formData, setFormData] = useState(EMPTY_FORM);
  // Snapshot of the form values as they were when the dialog opened for editing.
  // Used to submit only the fields the user has intentionally changed, so an
  // identity-only correction (e.g. fixing a client-name spelling) never
  // resubmits unchanged engineering-summary fields.
  const [originalFormData, setOriginalFormData] = useState(EMPTY_FORM);
  const [editError, setEditError] = useState(null);
  // Length-unit display preference (mm / cm / m). Presentation only: the form's
  // room dimensions stay in canonical metres whichever unit is shown.
  const [unit, setUnit] = useState(() => getLastUsedMeasurementUnit());
  const [originalUnit, setOriginalUnit] = useState(() => getLastUsedMeasurementUnit());
  const [isSaving, setIsSaving] = useState(false);
  const [createStatus, setCreateStatus] = useState(null);
  const creating = useRef(false);
  const isAdmin = user?.role === 'admin';
  const accountId = user?.access_context?.account?.id || user?.account_id;
  const operationKey = user?.id && accountId ? `soundproof.pendingCreate.${user.id}.${accountId}` : null;
  const navigate = useNavigate();

  // When editProject changes (or dialog opens), populate form
  useEffect(() => {
    setCreateStatus(null);
    setEditError(null);
    if (isEditMode && editProject) {
      const populated = {
        name: editProject.name || "",
        client_name: editProject.client || "",
        project_reference: editProject.project_reference || "",
        project_status: normalizeStatusId(editProject.status || "prospective"),
        room_length: editProject.roomLength != null ? String(editProject.roomLength) : "",
        room_width: editProject.roomWidth != null ? String(editProject.roomWidth) : "",
        room_height: editProject.roomHeight != null ? String(editProject.roomHeight) : "",
        dolby_config: editProject.dolby_config || "",
        target_spl: editProject.target_spl ?? 105,
        amplifier_power: editProject.amplifier_power != null ? String(editProject.amplifier_power) : "",
        notes: editProject.notes || "",
      };
      setFormData(populated);
      setOriginalFormData(populated);
      const savedUnit = normaliseMeasurementUnit(editProject.measurement_unit);
      setUnit(savedUnit);
      setOriginalUnit(savedUnit);
    } else if (!isEditMode) {
      // New project: start from the user's most recent selection.
      const lastUnit = getLastUsedMeasurementUnit();
      setUnit(lastUnit);
      setOriginalUnit(lastUnit);
      if (open && !isAdmin && operationKey) {
        try {
          const pending = readPendingCreation(operationKey);
          if (pending) setCreateStatus('RECOVER');
        } catch { setCreateStatus('STORAGE_UNAVAILABLE'); }
      }
      setFormData(EMPTY_FORM);
      setOriginalFormData(EMPTY_FORM);
    }
  }, [editProject, open, operationKey, isAdmin]);

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if(briefDirty)return;
    if (creating.current) return;
    setEditError(null);
    try {
      if (isEditMode) {
        // Submit ONLY the fields the user has intentionally changed. Comparing
        // the current form against the snapshot taken when the dialog opened
        // means a client-name-only correction sends only client_name, and
        // unchanged engineering-summary fields (room dimensions, Dolby config,
        // target SPL, amplifier power) are never resubmitted.
        const { payload, hasChanges } = buildProjectEditPayload(originalFormData, formData);
        const unitChanged = unit !== originalUnit;
        if (!hasChanges && !unitChanged) {
          // Nothing changed — close without a write.
          onOpenChange(false);
          return;
        }
        setIsSaving(true);
        let updated = null;
        if (hasChanges) {
          try {
            updated = await Project.update(editProject.id, payload);
          } catch (saveErr) {
            // Keep the user's edited values in the form so they can retry without
            // re-entering the information. Do not close the dialog. Preserve the
            // existing System Health instrumentation by re-throwing to the outer
            // catch, which records the failure for admin investigation.
            throw saveErr;
          }
        }
        // The unit is a project-level display preference, saved only when the
        // user explicitly changed it. It never touches design state.
        if (unitChanged) {
          hydrateProjectMeasurementUnit(editProject.id, originalUnit);
          await setProjectMeasurementUnit(editProject.id, unit);
          onMeasurementUnitChanged && onMeasurementUnitChanged(editProject.id, unit);
        }
        // The backend confirmed the update. Only now refresh identity surfaces
        // and propagate the new record, so the new value is never shown as
        // saved before the backend confirms it.
        if (updated) {
          refreshProjectIdentityAfterEdit(editProject.id, updated);
          onProjectUpdated && onProjectUpdated(updated);
        }
        onOpenChange(false);
      } else {
        creating.current = true;
        setCreateStatus('SUBMITTING');
        try {
          const createPayload = {
            name: formData.name,
            client_name: formData.client_name,
            project_reference: formData.project_reference,
            project_status: formData.project_status,
            room_length: formData.room_length ? parseFloat(formData.room_length) : null,
            room_width: formData.room_width ? parseFloat(formData.room_width) : null,
            room_height: formData.room_height ? parseFloat(formData.room_height) : null,
            dolby_config: formData.dolby_config,
            target_spl: formData.target_spl,
            amplifier_power: formData.amplifier_power ? parseInt(formData.amplifier_power) : null,
            notes: formData.notes,
            ...(initialBrief ? {approved_summary:initialBrief} : {}),
            acoustic_treatment_enabled: false,
            measurement_unit: unit,
          };
          let payload = createPayload;
          if (!isAdmin) {
            if (!operationKey) throw new Error('Dealer identity unavailable');
            const pending = readPendingCreation(operationKey);
            if (createStatus === 'RECOVER' && !pending) {
              setCreateStatus('STORAGE_UNAVAILABLE');
              return;
            }
            payload = pending || { ...createPayload, request_id: crypto.randomUUID() };
            if (!pending) sessionStorage.setItem(operationKey, JSON.stringify(payload));
          }
          const res = await base44.functions.invoke('createProfessionalProject', payload);
          const result = res.data;
          if (result.status === 'SUCCESS' && result.project?.id) {
            if (!isAdmin) sessionStorage.removeItem(operationKey);
            rememberMeasurementUnitForNewProjects(unit);
            setFormData(EMPTY_FORM);
            setCreateStatus(null);
            onProjectCreated && onProjectCreated(result.project);
            onOpenChange(false);
          } else {
            if (!isAdmin && result.status === 'OUT_OF_CAPACITY') sessionStorage.removeItem(operationKey);
            setCreateStatus(result.status === 'OUT_OF_CAPACITY' || isAdmin ? result.status || 'CREATION_FAILED' : 'RECOVER');
          }
        } catch (err) {
          const result = err?.response?.data;
          if (result?.status === 'OUT_OF_CAPACITY') {
            if (!isAdmin) sessionStorage.removeItem(operationKey);
            setCreateStatus('OUT_OF_CAPACITY');
          } else if (result?.status === 'ACCOUNT_NOT_LINKED') {
            setCreateStatus('ACCOUNT_NOT_LINKED');
          } else if (result?.status === 'DEALER_NOT_LINKED') {
            setCreateStatus('DEALER_NOT_LINKED');
          } else {
            let status = 'CREATION_FAILED';
            if (!isAdmin) {
              try { status = operationKey && readPendingCreation(operationKey) ? 'RECOVER' : 'STORAGE_UNAVAILABLE'; }
              catch { status = 'STORAGE_UNAVAILABLE'; }
            }
            setCreateStatus(status);
          }
        }
      }
    } catch (error) {
      console.error("Failed to save project",error?.response?.status);
      // Keep the user's edited values in the form (do not reset/close) so they
      // can retry. The error is surfaced inline and the technical cause
      // remains available to administrators via the existing System Health
      // instrumentation that observes Project update failures.
      setEditError(error?.message || "Failed to save project. Please try again.");
    } finally {
      creating.current = false;
      setIsSaving(false);
    }
    };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-white border-[#DCDBD6] text-[#1B1A1A] max-w-2xl overflow-y-auto max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold font-header">{isEditMode ? "Edit Cinema Project" : "Create New Cinema Project"}</DialogTitle>
        </DialogHeader>
        
        {createStatus && createStatus !== 'SUBMITTING' ? (
          <CreateProjectStatusPanel
            status={createStatus}
            onPurchaseProjects={() => {
              setCreateStatus(null);
              onOpenChange(false);
              navigate('/PurchaseProjects');
            }}
            onRetry={createStatus === 'RECOVER' ? () => handleSubmit() : () => setCreateStatus(null)}
            onClose={() => {
              setCreateStatus(null);
              onOpenChange(false);
            }}
          />
        ) : (
        <form onSubmit={handleSubmit} className="space-y-6 font-body">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <Label className="text-[#3E4349]">Project Name *</Label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({...formData, name: e.target.value})}
                className="bg-white border-[#DCDBD6] text-[#1B1A1A]"
                placeholder="e.g. Johnson Family Cinema"
                required
              />
            </div>
            
            <div>
              <Label className="text-[#3E4349]">Client Name</Label>
              <Input
                value={formData.client_name}
                onChange={(e) => setFormData({...formData, client_name: e.target.value})}
                className="bg-white border-[#DCDBD6] text-[#1B1A1A]"
                placeholder="Client name"
              />
            </div>

            <div>
              <Label className="text-[#3E4349]">Project Reference</Label>
              <Input
                value={formData.project_reference}
                onChange={(e) => setFormData({...formData, project_reference: e.target.value})}
                className="bg-white border-[#DCDBD6] text-[#1B1A1A]"
                placeholder="e.g. AC-2026-014"
              />
            </div>

            <div>
              <Label className="text-[#3E4349]">Project Status</Label>
              <Select
                value={formData.project_status}
                onValueChange={(value) => setFormData({...formData, project_status: value})}
              >
                <SelectTrigger className="bg-white border-[#DCDBD6] text-[#1B1A1A]">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent className="bg-white border-[#DCDBD6]">
                  {activeStatuses.map((s) => (
                    <SelectItem key={s.status_id} value={s.status_id} className="text-[#1B1A1A]">
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[#3E4349]">Dolby Configuration</Label>
              <Select 
                value={formData.dolby_config} 
                onValueChange={(value) => setFormData({...formData, dolby_config: value})}
              >
                <SelectTrigger className="bg-white border-[#DCDBD6] text-[#1B1A1A]">
                  <SelectValue placeholder="Select Dolby config" />
                </SelectTrigger>
                <SelectContent className="bg-white border-[#DCDBD6]">
                  {dolbyConfigs.map((config) => (
                    <SelectItem key={config.value} value={config.value} className="text-[#1B1A1A]">
                      {config.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2 flex items-center justify-between pt-1">
              <span className="text-sm font-semibold text-[#1B1A1A]">Room Dimensions</span>
              <MeasurementUnitSelector value={unit} onChange={setUnit} />
            </div>

            <div>
              <Label className="text-[#3E4349]">Room Length ({unit})</Label>
              <LengthField
                valueM={toMetres(formData.room_length)}
                unit={unit}
                onCommitM={(m) => setFormData((f) => ({ ...f, room_length: m == null ? "" : String(m) }))}
                className="bg-white border-[#DCDBD6] text-[#1B1A1A]"
              />
            </div>

            <div>
              <Label className="text-[#3E4349]">Room Width ({unit})</Label>
              <LengthField
                valueM={toMetres(formData.room_width)}
                unit={unit}
                onCommitM={(m) => setFormData((f) => ({ ...f, room_width: m == null ? "" : String(m) }))}
                className="bg-white border-[#DCDBD6] text-[#1B1A1A]"
              />
            </div>

            <div>
              <Label className="text-[#3E4349]">Room Height ({unit})</Label>
              <LengthField
                valueM={toMetres(formData.room_height)}
                unit={unit}
                onCommitM={(m) => setFormData((f) => ({ ...f, room_height: m == null ? "" : String(m) }))}
                className="bg-white border-[#DCDBD6] text-[#1B1A1A]"
              />
            </div>

            <div>
              <Label className="text-[#3E4349]">Target SPL (dB) LCR</Label>
              <Select 
                value={formData.target_spl.toString()} 
                onValueChange={(value) => setFormData({...formData, target_spl: parseInt(value)})}
              >
                <SelectTrigger className="bg-white border-[#DCDBD6] text-[#1B1A1A]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-white border-[#DCDBD6]">
                  {splOptions.map((opt, i) => (
                    <SelectItem key={i} value={opt.value} className="text-[#1B1A1A]">{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2">
              <Label className="text-[#3E4349]">Dealer notes · excluded from client writing</Label>
              <Textarea
                value={formData.notes}
                onChange={(e) => setFormData({...formData, notes: e.target.value})}
                className="bg-white border-[#DCDBD6] text-[#1B1A1A] h-24"
                placeholder="For the project team only. Keep customer-facing priorities in the Client Brief."
              />
            </div>
          </div>

          <details className="my-4 border-y border-[#deddd6] py-3">
            <summary className="cursor-pointer text-[#213428] font-medium">Client Brief · optional</summary>
            <div className="mt-4">
              <ProjectBrief projectId={editProject?.id} versionId={editProject?.active_version_id}
                initial={initialBrief} onStage={isEditMode?undefined:stageBrief} onDirty={setBriefDirty}/>
            </div>
          </details>
          {briefDirty&&<p className="text-sm">Save the brief or discard its changes to continue.</p>}
          {isEditMode && editError && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {editError}
            </div>
          )}
          <div className="flex w-full shrink-0 justify-end gap-3 pt-4 pb-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="border-[#DCDBD6] text-[#3E4349]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={briefDirty || !formData.name || createStatus === 'SUBMITTING' || isSaving}
              className="hover:bg-[#3E4349]"
              style={{ backgroundColor: "#1B1A1A", color: "#FFFFFF" }}
            >
              {createStatus === 'SUBMITTING' ? "Creating..." : isSaving ? "Saving..." : isEditMode ? "Save Changes" : "Create Project"}
            </Button>
          </div>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}