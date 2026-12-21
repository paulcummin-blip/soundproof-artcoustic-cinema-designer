/**
 * bassCapabilityPresentation.jsx
 * ------------------------------
 * REPORT-08E. The P14 and P18 assessment, shared by the Visual Report page and
 * the page the Technical Report actually prints, so the screen preview and the
 * issued PDF state the same thing in the same order at the same emphasis.
 *
 * P14 — BASS OUTPUT CAPABILITY
 *   The published P14 result IS the selected design target and its grade. The
 *   predicted post-EQ capability is stated beside it as its own quantity, with
 *   the conditions it was assessed under, and never as a second, competing
 *   grade: the grade is not raised from the capability figure.
 *
 *   The difference between the target and the capability is never stated,
 *   named or drawn as a surplus. The capability the authority publishes has
 *   already had the positive equalisation demand and the safety margin
 *   deducted, so describing the remainder as spare headroom would count the
 *   same allowance twice (permanent requirement, register section 4).
 *
 * P18 — LOW-FREQUENCY EXTENSION
 *   Three columns: the predicted extension in Hz, the −3 dB assessment
 *   reference, and the published RP22 performance level as the standard compact
 *   grading pill. The minimum or recommended basis the level was graded on is
 *   retained as supporting text beneath the level, so it explains the grade
 *   without displacing it or dominating the assessment. The scale carries the
 *   published thresholds of the basis actually used, and it never suggests that
 *   the P14 output capability is available at the extension frequency: they are
 *   different assessments of the same system.
 *
 *   The level therefore appears once per parameter: in its own column for P18,
 *   and at the heading for P14, whose three columns are the target, the
 *   capability and the attainment rather than the grade.
 *
 * Every figure is read from the published engineering summary through
 * selectClientBassPerformance. Nothing here recalculates, re-grades or infers,
 * and no engineering value, threshold or result is changed by this presentation.
 */

import React from 'react';
import RP22GradingPill from '@/components/ui/RP22GradingPill';
import BassExtensionScale from './BassExtensionScale';
import { isAssessedLevel } from './visualReportSeatStyle';
import { formatSplDisplay } from '@/components/utils/splDisplayFormatter';
import {
  REPORT_FONT_HEADING as HEADING_FONT,
  REPORT_FONT_BODY as BODY_FONT,
  reportTypeRole,
} from '@/components/report/typography/reportTypography';

/** The hairline that separates the assessment's columns. */
const RULE = '#E2DFDA';

const MINUS = '\u2212';

const GEOMETRY = {
  screen: {
    heading: {
      fontSize: 12, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase',
      color: '#625143', fontFamily: HEADING_FONT,
    },
    label: { fontSize: 10, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#625143' },
    value: { fontSize: 26, fontWeight: 400, fontFamily: HEADING_FONT, color: '#213428', lineHeight: 1.1 },
    supporting: { fontSize: 12, color: '#625143', lineHeight: 1.45 },
    headingGap: 14,
    columnsTop: 14,
    valueTop: 8,
    supportingTop: 6,
    columnGap: 24,
    blockGap: 44,
    pillVariant: undefined,
    scaleVariant: 'screen',
  },
  print: {
    heading: { ...reportTypeRole('parameterTitle'), textTransform: 'uppercase', letterSpacing: '0.08em' },
    label: reportTypeRole('tableHeading'),
    value: reportTypeRole('keyResult'),
    supporting: reportTypeRole('caption'),
    headingGap: '2.5mm',
    columnsTop: '3mm',
    valueTop: '1.5mm',
    supportingTop: '1.5mm',
    columnGap: '6mm',
    blockGap: '7mm',
    pillVariant: 'print',
    scaleVariant: 'print',
  },
};

/**
 * The parameter heading, with its published grade where the grade belongs to the
 * heading. P14 states its grade here; P18 states its grade in the third column
 * of its own assessment, so a level is never printed twice on one block.
 */
function ParameterHeading({ title, level = null, geometry }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: geometry.headingGap, width: '100%' }}>
      <div style={{ ...geometry.heading, flex: 1, minWidth: 0 }}>{title}</div>
      {level ? <RP22GradingPill level={level} variant={geometry.pillVariant} /> : null}
    </div>
  );
}

/** Three equal columns, separated by hairlines, aligned to the content width. */
function AssessmentColumns({ columns, geometry }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', width: '100%', marginTop: geometry.columnsTop }}>
      {columns.map((column, index) => (
        <div
          key={column.label}
          style={{
            flex: 1,
            minWidth: 0,
            boxSizing: 'border-box',
            borderLeft: index === 0 ? 'none' : `1px solid ${RULE}`,
            marginLeft: index === 0 ? 0 : geometry.columnGap,
            paddingLeft: index === 0 ? 0 : geometry.columnGap,
          }}
        >
          <div style={geometry.label}>{column.label}</div>
          <div style={{ ...geometry.value, marginTop: geometry.valueTop }}>{column.value}</div>
          {column.supporting ? (
            <div style={{ ...geometry.supporting, marginTop: geometry.supportingTop }}>{column.supporting}</div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** One assessment that has no published result, stated in the page's own words. */
function NotCalculated({ geometry }) {
  return (
    <div style={{ ...geometry.supporting, marginTop: geometry.columnsTop, fontSize: geometry.label.fontSize }}>
      NOT CALCULATED
    </div>
  );
}

export default function BassCapabilityAssessment({ bassPerformance, variant = 'screen' }) {
  if (!bassPerformance) return null;
  const geometry = GEOMETRY[variant] || GEOMETRY.screen;
  const { p14, p18 } = bassPerformance;

  const hasP14 = Boolean(p14 && isAssessedLevel(p14.achievedLevel));
  const hasP18 = Boolean(p18 && isAssessedLevel(p18.achievedLevel));

  // P14 — the selected target, the predicted capability it was assessed
  // against, and whether that target was reached.
  const p14Attainment = p14?.pass === true ? 'Achieved' : p14?.pass === false ? 'Not achieved' : 'Not stated';
  const p14Columns = [
    {
      label: 'Selected design target',
      value: formatSplDisplay(p14?.requestedTargetDb),
      supporting: `Target basis: ${p14?.targetBasisLabel || 'Minimum'}`,
    },
    {
      label: 'Predicted post-EQ capability',
      value: formatSplDisplay(p14?.achievedCapabilityDb),
      supporting: 'After equalisation and the applicable safety margin',
    },
    {
      label: 'Target attainment',
      value: p14Attainment,
      supporting: 'At the reference position',
    },
  ];

  // P18 — the extension itself, the reference it is assessed against, and the
  // published RP22 performance level. The grading basis explains the level; it
  // never stands in place of it.
  const p18Hz = Number(p18?.achievedHz);
  const p18BasisLabel = p18?.targetBasisLabel || 'Minimum';
  const p18Columns = [
    {
      label: 'Predicted extension',
      value: Number.isFinite(p18Hz) && p18Hz > 0 ? `${Math.floor(p18Hz)} Hz` : '—',
      supporting: `At the ${MINUS}3 dB point of the in-room response`,
    },
    {
      label: 'Assessment reference',
      value: `${MINUS}3 dB`,
      supporting: 'From the in-room reference level',
    },
    {
      label: 'RP22 performance level',
      value: <RP22GradingPill level={p18?.achievedLevel} variant={geometry.pillVariant} />,
      supporting: `Graded on the ${p18BasisLabel.toLowerCase()} basis`,
    },
  ];

  return (
    <div style={{ width: '100%', fontFamily: BODY_FONT }}>
      <div>
        <ParameterHeading title="P14 — Bass Output Capability" level={p14?.achievedLevel} geometry={geometry} />
        {hasP14 ? <AssessmentColumns columns={p14Columns} geometry={geometry} /> : <NotCalculated geometry={geometry} />}
      </div>

      <div style={{ marginTop: geometry.blockGap }}>
        {/* The published level is stated once, in the third column below. */}
        <ParameterHeading title="P18 — Low-Frequency Extension" geometry={geometry} />
        {hasP18 ? (
          <>
            <AssessmentColumns columns={p18Columns} geometry={geometry} />
            <div style={{ marginTop: geometry.columnsTop }}>
              <BassExtensionScale
                achievedHz={p18?.achievedHz}
                targetBasis={p18?.targetBasis}
                variant={geometry.scaleVariant}
              />
            </div>
          </>
        ) : (
          <NotCalculated geometry={geometry} />
        )}
      </div>
    </div>
  );
}