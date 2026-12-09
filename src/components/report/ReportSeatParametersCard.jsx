import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import RP22GradingPill from '../ui/RP22GradingPill';
import { normalizeLevelForDisplay } from '../utils/rp22LevelDisplay';
import SeatComplianceSummary from './SeatComplianceSummary';
import { roundDbValue } from '@/components/utils/splDisplayFormatter';
import { formatSeatLabel } from '../utils/seatLabel';
import useMeasurementUnit from '@/components/hooks/useMeasurementUnit';
import { formatLength } from '@/components/utils/measurementUnits';

// Distances are presented in the project's measurement unit. Canonical metres
// come from the snapshot's numeric fields; the legacy text is parsed only when
// a snapshot predates them.
const formatMetricMeters = (metres, text, unit) => {
    if (Number.isFinite(Number(metres))) return formatLength(metres, unit);
    const match = String(text || '').match(/-?\d+(?:\.\d+)?/);
    if (!match) return null;
    return formatLength(Number(match[0]), unit);
};

const getSeatWallContextLine = (tooltipData, unit) => {
    const m = tooltipData?.positionM;
    if (m && Number.isFinite(m.sideWallM) && Number.isFinite(m.frontWallM)) {
        return `SW ${formatLength(m.sideWallM, unit)} · FW ${formatLength(m.frontWallM, unit)}`;
    }
    const matches = String(tooltipData?.position || '').match(/-?\d+(?:\.\d+)?(?=m)/g);
    if (!matches || matches.length < 2) return null;
    return `SW ${formatLength(Number(matches[0]), unit)} · FW ${formatLength(Number(matches[1]), unit)}`;
};

export default function ReportSeatParametersCard({
    seats,
    hasSeats,
    reportSeatHudById,
    app,
    rspSeatId,
    analysisResult,
}) {
    const { unit } = useMeasurementUnit();
    return (
        <Card className="bg-[#FFFFFF] border-[#DCDBD6] mt-6">
            <CardHeader>
                <CardTitle className="text-[#1B1A1A] font-header">
                    RP22 Parameters (Seat)
                </CardTitle>
            </CardHeader>
            <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
                    {!hasSeats ? (
                        <p className="text-sm text-[#3E4349]">
                            No seats defined yet. Configure seating in Room Designer.
                        </p>
                    ) : seats.map((seat, seatIdx) => {
                        const seatId = seat?.id || '—';

                        const tooltipData =
                            reportSeatHudById?.[seatId] ??
                            app?.seatMetricsById?.[seatId] ??
                            null;
                        const rp23 = tooltipData?.rp23 || {};
                        const rp22Hud = tooltipData?.rp22 || {};

                        if (rp22Hud?.p9) {
                          console.log("P9 HUD DEBUG", {
                            seatId,
                            p9: rp22Hud.p9,
                            p9Detail: rp22Hud.p9Detail,
                            tooltipData,
                          });
                        }

                        const getRp22Metric = (key) => {
                            const n = parseInt(String(key).replace("p", ""), 10);
                            if (!Number.isFinite(n)) return null;
                            return rp22Hud[key] ?? rp22Hud[`p${n}`] ?? rp22Hud[n] ?? rp22Hud[String(n)] ?? null;
                        };

                        const isPrimary = tooltipData?.isPrimary || false;
                        const isRsp = seatId === rspSeatId;
                        const suffix = isRsp ? '(RSP)' : (isPrimary ? '(Primary)' : '(Secondary)');
                        const suffixColor = isRsp ? '#213428' : (isPrimary ? '#625143' : '#3E4349');
                        const screenDistance = formatMetricMeters(tooltipData?.distanceToScreenM, tooltipData?.distanceToScreen, unit);
                        const rspDistance = formatMetricMeters(tooltipData?.distanceToMLPM, tooltipData?.distanceToMLP, unit);
                        const seatDistanceLine = [
                            screenDistance ? `Screen ${screenDistance}` : null,
                            rspDistance ? `RSP ${rspDistance}` : null,
                        ].filter(Boolean).join(' · ');
                        const seatWallContextLine = getSeatWallContextLine(tooltipData, unit);

                        return (
                            <div
                                key={seatId}
                                className="rp22-card-wrap print-avoid-break flex flex-col h-full"
                                data-seat-index={seatIdx}
                                style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
                            >
                                <Card className="rp22-seat-card border-[#E6E4DD]">
                                    <CardHeader className="pb-2">
                                        <CardTitle className="text-sm font-semibold text-[#1B1A1A] flex items-center gap-2" style={{ fontFamily: 'Futura PT Light, Century Gothic, sans-serif' }}>
                                            {formatSeatLabel(seatId)}{' '}
                                            <span className="text-xs font-semibold" style={{ fontFamily: 'Futura PT Light, Century Gothic, sans-serif', color: suffixColor }}>{suffix}</span>
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="space-y-2.5 text-xs">
                                        <div className="flex justify-between items-center">
                                            <div className="flex items-baseline gap-2">
                                                <span className="font-normal text-[#3E4349]">RP23 Horizontal:</span>
                                                <span className="text-sm font-bold text-[#1B1A1A]">
                                                    {rp23?.formatted && rp23.formatted !== '—' ? rp23.formatted : '—'}
                                                </span>
                                            </div>
                                            <RP22GradingPill level={rp23?.level || '—'} />
                                        </div>

                                        {(seatDistanceLine || seatWallContextLine) && (
                                            <div className="space-y-0.5 text-[11px] leading-tight text-[#625143]">
                                                {seatDistanceLine && <div>{seatDistanceLine}</div>}
                                                {seatWallContextLine && <div>{seatWallContextLine}</div>}
                                            </div>
                                        )}

                                        {['p1', 'p4', 'p5', 'p6', 'p9', 'p10', 'p16', 'p17', 'p20'].map((key) => {
                                            const metric = getRp22Metric(key);
                                            const paramNum = parseInt(key.substring(1));
                                            return (
                                                <div key={key}>
                                                    <div className="flex items-baseline justify-between">
                                                        <div className="flex items-baseline gap-2">
                                                            <span className="font-normal text-[#3E4349]">P{paramNum}:</span>
                                                            <span className="text-sm font-bold text-[#1B1A1A]">
                                                                {metric ? (metric.formatted || metric.hudLabel || '—') : '—'}
                                                            </span>
                                                        </div>
                                                        <RP22GradingPill
                                                            level={metric ? normalizeLevelForDisplay(metric.level) : '—'}
                                                        />
                                                    </div>
                                                    {metric && key === 'p16' && metric.perSpeaker && metric.perSpeaker.length > 0 && (
                                                        <div className="text-[10px] text-gray-500 pl-2 mt-0.5">
                                                            {metric.perSpeaker.map(s =>
                                                                `${s.role} ${Math.floor(s.angleDeg || 0)}° / ${s.lossLabel || '—'}`
                                                            ).join(', ')}
                                                        </div>
                                                    )}
                                                    {metric && key === 'p17' && metric.worstRole && (
                                                        <div className="text-[10px] text-gray-500 pl-2 mt-0.5">
                                                            Worst: {metric.worstRole} ({Math.floor(metric.worstAngleDeg || 0)}° / {roundDbValue(metric.worstLossDb) ?? '—'} dB)
                                                        </div>
                                                    )}
                                                    {metric && key === 'p9' && metric.debugText && (
                                                        <div className="text-[10px] text-gray-500 pl-2 mt-0.5 whitespace-pre-wrap break-words">
                                                            {metric.debugText}
                                                        </div>
                                                    )}
                                                    {metric && key === 'p9' && (
                                                        <pre className="text-[10px] text-gray-400 pl-2 mt-0.5 whitespace-pre-wrap break-words overflow-x-auto">
                                                            {JSON.stringify(metric, null, 2)}
                                                        </pre>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </CardContent>
                                </Card>
                            </div>
                        );
                    }).filter(Boolean)}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
                    <SeatComplianceSummary position='left' />
                    <SeatComplianceSummary position='middle' />
                    <SeatComplianceSummary position='right' />
                </div>
            </CardContent>
        </Card>
    );
}