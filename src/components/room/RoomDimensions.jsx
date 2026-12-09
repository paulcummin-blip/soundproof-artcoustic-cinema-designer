import React from "react";
import { RotateCw, AlertTriangle } from "lucide-react";
import { Label } from "@/components/ui/Label";
import LengthField from "@/components/units/LengthField";
import MeasurementUnitSelector from "@/components/units/MeasurementUnitSelector";
import useMeasurementUnit from "@/components/hooks/useMeasurementUnit";
import { useAppState } from "@/components/AppStateProvider";
import PlanDisplayToggle from "@/components/room/PlanDisplayToggle";
import { useRotateRoom } from "@/components/room/useRotateRoom";
import RotateRoomConfirmDialog from "@/components/room/RotateRoomConfirmDialog";
import { roomDimsIntegrityMessage, roomDimsIntegrityBlocksCalculation } from "@/components/utils/roomDimensionsIntegrity";

// Canonical room geometry stays in metres at true 1 mm resolution
// (1 mm = 0.1 cm = 0.001 m), identical whichever display unit is chosen.
const ROOM_DIM_PRECISION_M = 0.001;
const dimValueM = (value) => (Number(value) > 0 ? Number(value) : null);

export default function RoomDimensions({ disabled, speakerPositionsView, onSpeakerPositionsViewChange, speakerPositionsDisabled = false }) {
  const { roomDims, setRoomWidthM, setRoomLengthM, setRoomHeightM, overlays, setOverlays, roomDimsIntegrity } = useAppState();
  const rotateRoom = useRotateRoom();
  const [rotateConfirmOpen, setRotateConfirmOpen] = React.useState(false);
  const integrityMessage = roomDimsIntegrityMessage(roomDimsIntegrity);
  const dimsBlocked = roomDimsIntegrityBlocksCalculation(roomDimsIntegrity);

  // Project-level length-unit preference (presentation only; geometry is metres).
  const { unit, setUnit } = useMeasurementUnit();
  const commitSetters = { width: setRoomWidthM, length: setRoomLengthM, height: setRoomHeightM };
  // A cleared field (null) restores the saved value; only a valid size is committed.
  const commitDimensionM = (key, metres) => {
    if (metres != null) commitSetters[key](metres);
  };

  // Mutual exclusivity (Plan View only): only one of Room Dimensions /
  // Speaker Positions can be ON at the same time on the plan. In Front / Side /
  // Isometric the Speaker Positions control is disabled, so toggling Room
  // Dimensions there must NOT touch the saved Plan View Speaker Positions
  // preference — it is a plan-only overlay and its value is preserved.
  const handleRoomDimsToggle = (next) => {
    if (!setOverlays) return;
    setOverlays((prev) => ({ ...(prev || {}), ROOM_DIMS: next }));
    if (next && !speakerPositionsDisabled) onSpeakerPositionsViewChange("off");
  };

  const handleSpeakerPositionsToggle = (next) => {
    if (speakerPositionsDisabled) return;
    const nextView = next ? "plan" : "off";
    if (next && setOverlays) {
      setOverlays((prev) => ({ ...(prev || {}), ROOM_DIMS: false }));
    }
    onSpeakerPositionsViewChange(nextView);
  };

  // Normalise legacy state where both were ON: prefer Room Dimensions.
  // Plan View only — never overwrite the Plan preference from another view.
  React.useEffect(() => {
    if (speakerPositionsDisabled) return;
    if (overlays?.ROOM_DIMS && speakerPositionsView === "plan") {
      onSpeakerPositionsViewChange("off");
    }
  }, [overlays?.ROOM_DIMS, speakerPositionsView, onSpeakerPositionsViewChange, speakerPositionsDisabled]);

  const compactInputStyle = {
    border: "1px solid #DCDBD6",
    borderRadius: "8px",
    padding: "8px 10px",
    background: disabled ? "#F3F3F3" : "#FFF",
    color: "#1B1A1A",
    fontSize: "14px",
    width: "100%",
  };

  const groupTitleStyle = {
    fontSize: "11px",
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: "#625143",
    marginBottom: "10px",
  };

  const fieldLabelStyle = "block mb-1.5 text-xs text-[#6B7280]";

  return (
    <div className="space-y-5">
      {/* Room dimensions integrity warning — shown when an established project
          has missing or invalid stored dimensions. Defaults must not be
          presented as confirmed saved geometry. */}
      {dimsBlocked && integrityMessage && (
        <div
          role="alert"
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'flex-start',
            padding: '10px 12px',
            borderRadius: 8,
            border: '1px solid #E5A85A',
            background: '#FBF3E5',
            color: '#7A4F1A',
            fontSize: 12,
            lineHeight: 1.4,
          }}
        >
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: '#B8761E' }} />
          <div>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>Room dimensions required</div>
            <div>{integrityMessage}</div>
            <div style={{ marginTop: 4, fontWeight: 500 }}>
              Enter the correct dimensions below and save to enable RP22 calculations.
            </div>
          </div>
        </div>
      )}

      {/* Room Size group — three compact equal-width columns */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <div style={{ ...groupTitleStyle, marginBottom: 0 }}>Room Size</div>
          <MeasurementUnitSelector value={unit} onChange={setUnit} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label htmlFor="room-length" className={fieldLabelStyle}>Length ({unit})</Label>
            <LengthField
              id="room-length"
              valueM={dimValueM(roomDims?.lengthM)}
              unit={unit}
              precisionM={ROOM_DIM_PRECISION_M}
              onCommitM={(m) => commitDimensionM('length', m)}
              disabled={disabled}
              style={compactInputStyle}
            />
          </div>

          <div>
            <Label htmlFor="room-width" className={fieldLabelStyle}>Width ({unit})</Label>
            <LengthField
              id="room-width"
              valueM={dimValueM(roomDims?.widthM)}
              unit={unit}
              precisionM={ROOM_DIM_PRECISION_M}
              onCommitM={(m) => commitDimensionM('width', m)}
              disabled={disabled}
              style={compactInputStyle}
            />
          </div>

          <div>
            <Label htmlFor="room-height" className={fieldLabelStyle}>Height ({unit})</Label>
            <LengthField
              id="room-height"
              valueM={dimValueM(roomDims?.heightM)}
              unit={unit}
              precisionM={ROOM_DIM_PRECISION_M}
              onCommitM={(m) => commitDimensionM('height', m)}
              disabled={disabled}
              style={compactInputStyle}
            />
          </div>
        </div>
      </div>

      {/* Rotate Room — swaps effective Width and Length, screen wall stays at top */}
      <button
        type="button"
        onClick={() => setRotateConfirmOpen(true)}
        disabled={disabled}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        style={{
          borderColor: "#DCDBD6",
          background: "#FFF",
          color: "#1B1A1A",
          fontFamily: "Didact Gothic, sans-serif",
        }}
      >
        <RotateCw className="w-3.5 h-3.5" />
        Rotate Room
      </button>

      <RotateRoomConfirmDialog
        open={rotateConfirmOpen}
        onCancel={() => setRotateConfirmOpen(false)}
        onConfirm={() => {
          setRotateConfirmOpen(false);
          rotateRoom();
        }}
      />

      {/* Plan Overlays group — matching toggle rows */}
      <div>
        <div style={groupTitleStyle}>Plan Overlays</div>
        <div className="space-y-3">
          <PlanDisplayToggle
            label="Show room dimensions"
            checked={!!overlays?.ROOM_DIMS}
            onChange={handleRoomDimsToggle}
            disabled={disabled}
          />

          <PlanDisplayToggle
            label="Speaker Positions"
            checked={speakerPositionsView === "plan"}
            onChange={handleSpeakerPositionsToggle}
            disabled={disabled || speakerPositionsDisabled}
            tooltip={speakerPositionsDisabled ? "Available in Plan View" : undefined}
          />
        </div>
      </div>

      {/* Room volume — quiet summary line */}
      {roomDims.widthM > 0 && roomDims.lengthM > 0 && roomDims.heightM > 0 && (
        <p style={{ fontSize: "12px", color: "#9CA3AF", fontStyle: "italic" }}>
          Room volume: {(roomDims.widthM * roomDims.lengthM * roomDims.heightM).toFixed(2)} m³
        </p>
      )}
    </div>
  );
}