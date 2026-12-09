import React from "react";
import useMeasurementUnit from "@/components/hooks/useMeasurementUnit";

export default function RvSeatRowLabels({
  rowFrontWallLabelSeatIds,
  rowDistanceLabelSeatIds,
  seats,
  scale,
  speakerPositionsView,
  exportMode,
  _overlays,
  toPx,
}) {
  const { fmtDrawing } = useMeasurementUnit();
  if (!Array.isArray(seats) || seats.length === 0) return null;

  const RY_M = 0.125;

  return (
    <g className="seat-row-labels">
      {seats.map((seat) => {
        const xM = Number(seat.x ?? seat.position?.x ?? 0);
        const yM = Number(seat.y ?? seat.position?.y ?? 0);
        const [seatX, seatY] = toPx(xM, yM);

        return (
          <g key={`labels-${seat.id}`}>
            {/* Front wall distance label (Speaker Positions plan only) */}
            {speakerPositionsView === 'plan' && rowFrontWallLabelSeatIds.has(seat.id) && (
              <text
                x={seatX}
                y={seatY + (RY_M * scale) + 18}
                textAnchor="middle"
                fontSize={11}
                fontFamily={exportMode === 'dimensions' ? 'Century Gothic, sans-serif' : 'system-ui, sans-serif'}
                fill="#1B1A1A"
                fontWeight={600}
                pointerEvents="none"
              >
                Front: {fmtDrawing(yM)}
              </text>
            )}
            
            {/* Row distance label (ROOM_DIMS overlay only) */}
            {_overlays?.ROOM_DIMS && exportMode !== 'dimensions' && rowDistanceLabelSeatIds.has(seat.id) && (
              <g>
                {/* Thin monochrome arrow, vertically centred on the 12px label text
                    (x-height centre sits ~4px above the baseline) and coloured to match it. */}
                <path
                  d={`M${seatX + 35} ${seatY + 1} V${seatY - 9} M${seatX + 32} ${seatY - 6} L${seatX + 35} ${seatY - 9} L${seatX + 38} ${seatY - 6}`}
                  fill="none"
                  stroke="#1B1A1A"
                  strokeWidth={1.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
                <text
                  x={seatX + 44}
                  y={seatY}
                  textAnchor="start"
                  fontSize={12}
                  fontFamily="system-ui, sans-serif"
                  fill="#1B1A1A"
                  pointerEvents="none"
                >
                  {fmtDrawing(yM)}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}