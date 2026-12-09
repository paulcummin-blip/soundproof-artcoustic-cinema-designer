import React from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import useMeasurementUnit from "@/components/hooks/useMeasurementUnit";

export default function AimLoudspeakerPanel({
  lcrAimMode, setLcrAimMode, isFrozen,
  screenFrontPlaneM,
  aimFrontWidesAtMLP, setAimFrontWidesAtMLP,
  aimSideSurroundsAtMLP, setAimSideSurroundsAtMLP,
  aimRearSurroundsAtMLP, setAimRearSurroundsAtMLP,
  inRoomDepthsCm,
  splAtRsp,
}) {
  const { fmt } = useMeasurementUnit();
  const _isNum = (v) => typeof v === "number" && Number.isFinite(v);
  // In-room depths arrive as whole centimetres; shown in the project's unit.
  const _depth = (cm) => (cm !== null && cm !== undefined ? fmt(cm / 100) : '—');
  const _formatPair = (labelA, valueA, labelB, valueB) => {
    if (!_isNum(valueA) || !_isNum(valueB)) return 'SPL @ RSP: —';
    return `SPL @ RSP: ${labelA} ${valueA} dB / ${labelB} ${valueB} dB`;
  };

  return (
    <div className="mt-4 mb-4 px-4">
      <div className="rounded-lg bg-[#F8F8F7] px-3 py-3">
        <div className="text-sm font-semibold text-gray-700">
          <span className="text-[#625143]">Loudspeaker Aiming</span>
        </div>
        <div className="space-y-2 mt-3">
          <div className="flex items-center justify-between">
            <Label htmlFor="aim-lcr" className="text-sm">Left / Right</Label>
            <Switch
              id="aim-lcr"
              checked={lcrAimMode === "angled"}
              onCheckedChange={(checked) => setLcrAimMode(checked ? "angled" : "flat")}
              disabled={isFrozen('speakers')}
            />
          </div>
          <div className="text-xs text-gray-500 pl-1 pt-1 text-right">
            Front wall → screen: {_isNum(screenFrontPlaneM) ? fmt(screenFrontPlaneM) : '—'}
          </div>
          <div className="text-xs text-gray-500 pl-1 pt-1 text-right">
            {_formatPair('L', splAtRsp?.leftRight?.L, 'R', splAtRsp?.leftRight?.R)}
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="aim-front-wides" className="text-sm">Front Wides</Label>
            <Switch
              id="aim-front-wides"
              checked={aimFrontWidesAtMLP || false}
              onCheckedChange={setAimFrontWidesAtMLP}
              disabled={isFrozen('speakers')}
            />
          </div>
          <div className="text-xs text-gray-500 pl-1 pt-1 text-right">
            In-room depth: {_depth(inRoomDepthsCm.frontWides)}
          </div>
          <div className="text-xs text-gray-500 pl-1 pt-1 text-right">
            {_formatPair('LW', splAtRsp?.frontWides?.LW, 'RW', splAtRsp?.frontWides?.RW)}
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="aim-side-surrounds" className="text-sm">Side Surrounds</Label>
            <Switch
              id="aim-side-surrounds"
              checked={aimSideSurroundsAtMLP || false}
              onCheckedChange={setAimSideSurroundsAtMLP}
              disabled={isFrozen('speakers')}
            />
          </div>
          <div className="text-xs text-gray-500 pl-1 pt-1 text-right">
            In-room depth: {_depth(inRoomDepthsCm.sideSurrounds)}
          </div>
          <div className="text-xs text-gray-500 pl-1 pt-1 text-right">
            {_formatPair('SL', splAtRsp?.sideSurrounds?.SL, 'SR', splAtRsp?.sideSurrounds?.SR)}
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="aim-rear-surrounds" className="text-sm">Rear Surrounds</Label>
            <Switch
              id="aim-rear-surrounds"
              checked={aimRearSurroundsAtMLP || false}
              onCheckedChange={setAimRearSurroundsAtMLP}
              disabled={isFrozen('speakers')}
            />
          </div>
          <div className="text-xs text-gray-500 pl-1 pt-1 text-right">
            In-room depth: {_depth(inRoomDepthsCm.rearSurrounds)}
          </div>
          <div className="text-xs text-gray-500 pl-1 pt-1 text-right">
            {_formatPair('SBL', splAtRsp?.rearSurrounds?.SBL, 'SBR', splAtRsp?.rearSurrounds?.SBR)}
          </div>
        </div>
      </div>
    </div>
  );
}