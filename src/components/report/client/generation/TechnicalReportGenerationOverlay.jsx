/**
 * TechnicalReportGenerationOverlay
 * --------------------------------
 * REPORT-05A. The dedicated, full-screen Technical Report generation screen.
 *
 * It is rendered into document.body through a portal, so it sits OUTSIDE the
 * report composition (.client-report-root) that the PDF capture clones. The report
 * underneath stays mounted exactly as the capture pipeline needs it; this screen
 * only covers it. It is screen-only and marked so print styles never carry it.
 *
 * Presentation only. Every status, tick, message and action is supplied by the
 * caller from lifecycle signals the generation page already holds. Nothing here
 * starts, retries, stores or registers anything.
 */

import React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check } from 'lucide-react';
import {
  REPORT_FONT_HEADING as HEADING,
  REPORT_FONT_BODY as BODY,
} from '@/components/report/typography/reportTypography';
import {
  GENERATION_MODE,
  REASSURANCE_AFTER_SECONDS,
  STEP_STATE,
  formatElapsed,
} from './technicalReportGeneration';
import { REPORT_PRINT_HEADER, REPORT_STRAPLINE } from '@/components/report/reportPrintHeader';

const GREEN = '#213428';
const CHARCOAL = '#1B1A1A';
const TAUPE = '#625143';
const MUTED = '#8A8477';
const PENDING = '#C3BCA9';
const BACKGROUND = '#F6F3EE';
const RULE = '#DCD6CB';
const FAIL = '#8B4A2B';
const FAIL_BG = '#F6E7E1';
const FAIL_BORDER = '#E4C9BC';

const HEADLINE = {
  [GENERATION_MODE.WORKING]: 'Your cinema design is coming together.',
  [GENERATION_MODE.READY]: 'Your Technical Report is ready.',
};

function StepMark({ state }) {
  const box = { width: 20, height: 20, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
  if (state === STEP_STATE.DONE) {
    return (
      <span style={{ ...box, borderRadius: '50%', background: GREEN }} aria-hidden="true">
        <Check style={{ width: 12, height: 12, color: '#FFFFFF' }} strokeWidth={3} />
      </span>
    );
  }
  if (state === STEP_STATE.ACTIVE) {
    return (
      <span style={box} aria-hidden="true">
        <span
          className="animate-spin"
          style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${RULE}`, borderTopColor: GREEN }}
        />
      </span>
    );
  }
  if (state === STEP_STATE.FAILED) {
    return <span style={box} aria-hidden="true"><AlertTriangle style={{ width: 16, height: 16, color: FAIL }} /></span>;
  }
  if (state === STEP_STATE.ATTENTION) {
    return (
      <span style={box} aria-hidden="true">
        <span style={{ width: 14, height: 14, borderRadius: '50%', border: `2px solid ${TAUPE}` }} />
      </span>
    );
  }
  return (
    <span style={box} aria-hidden="true">
      <span style={{ width: 14, height: 14, borderRadius: '50%', border: `1.5px solid ${PENDING}` }} />
    </span>
  );
}

function actionButton(primary) {
  return {
    fontFamily: BODY,
    fontSize: 13,
    cursor: 'pointer',
    borderRadius: 6,
    padding: '9px 20px',
    whiteSpace: 'nowrap',
    background: primary ? GREEN : 'transparent',
    color: primary ? '#FFFFFF' : GREEN,
    border: `1px solid ${GREEN}`,
  };
}

function Notice({ notice, tone, onRetryItem, onRetryGeneric }) {
  const failed = tone === 'failed';
  return (
    <div
      role={failed ? 'alert' : 'status'}
      style={{
        marginTop: 28,
        textAlign: 'left',
        padding: '16px 18px',
        borderRadius: 8,
        background: failed ? FAIL_BG : '#EFEBE3',
        border: `1px solid ${failed ? FAIL_BORDER : RULE}`,
      }}
    >
      <div style={{ fontSize: 14, color: failed ? FAIL : CHARCOAL, fontFamily: BODY, fontWeight: 600 }}>{notice.heading}</div>
      <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.55, color: failed ? FAIL : TAUPE, fontFamily: BODY }}>{notice.message}</p>
      {notice.items.map((item) => (
        <div key={item.key} style={{ marginTop: 12 }}>
          {item.message && item.message !== notice.message && (
            <p style={{ margin: '0 0 8px', fontSize: 13, lineHeight: 1.5, color: failed ? FAIL : TAUPE, fontFamily: BODY }}>{item.message}</p>
          )}
          {onRetryItem && (
            <button type="button" onClick={() => onRetryItem(item.key)} style={actionButton(true)}>{item.retryLabel}</button>
          )}
        </div>
      ))}
      {notice.items.length === 0 && notice.retryLabel && onRetryGeneric && (
        <div style={{ marginTop: 12 }}>
          <button type="button" onClick={onRetryGeneric} style={actionButton(true)}>{notice.retryLabel}</button>
        </div>
      )}
    </div>
  );
}

export default function TechnicalReportGenerationOverlay({
  mode = GENERATION_MODE.WORKING,
  steps = [],
  secondary = null,
  notice = null,
  elapsedSeconds = 0,
  stageSeconds = 0,
  projectName = null,
  versionLabel = null,
  waitingDetail = null,
  onRetryItem = null,
  onRetryGeneric = null,
  onBack = null,
  onView = null,
}) {
  if (typeof document === 'undefined') return null;

  const ready = mode === GENERATION_MODE.READY;
  const working = mode === GENERATION_MODE.WORKING;
  const failed = mode === GENERATION_MODE.FAILED;
  const calm = mode === GENERATION_MODE.PENDING || mode === GENERATION_MODE.ATTENTION;
  const headline = HEADLINE[mode] || HEADLINE[GENERATION_MODE.WORKING];
  const showReassurance = working && stageSeconds >= REASSURANCE_AFTER_SECONDS;
  const savingStage = steps[2]?.state === STEP_STATE.ACTIVE;

  const overlay = (
    <div
      className="client-report-screen-only"
      data-report-generation-overlay="true"
      role="dialog"
      aria-modal="true"
      aria-label="Technical Report"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        overflowY: 'auto',
        background: BACKGROUND,
        fontFamily: BODY,
      }}
    >
      <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '56px 24px' }}>
        <div style={{ width: '100%', maxWidth: 560, textAlign: 'center' }}>
          {/* The official Sound Proof logo, centred, with both positioning lines
              directly beneath it: the same lockup the main menu and the report
              covers carry. It is shown in every state of this screen — preparing,
              complete and failed — so the screen never changes identity. */}
          <img
            src={REPORT_PRINT_HEADER.logoUrl}
            alt="Sound Proof"
            style={{ display: 'block', width: 220, maxWidth: '70%', height: 'auto', margin: '0 auto' }}
          />
          <div style={{ marginTop: 12, fontSize: 13, fontStyle: 'italic', color: TAUPE, letterSpacing: '0.02em', textAlign: 'center' }}>
            {REPORT_STRAPLINE.title}
          </div>
          <div style={{ marginTop: 4, fontSize: 10, color: MUTED, letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'center' }}>
            {REPORT_STRAPLINE.sub}
          </div>
          <div style={{ width: 44, height: 1, background: PENDING, margin: '32px auto' }} />

          <div role="status" aria-live="polite">
            <h1 style={{ margin: 0, fontFamily: HEADING, fontSize: 34, lineHeight: 1.2, fontWeight: 300, color: GREEN, letterSpacing: '0.005em' }}>
              {headline}
            </h1>
            <p style={{ margin: '18px auto 0', maxWidth: 480, fontSize: 15, lineHeight: 1.65, color: TAUPE }}>
              {ready
                ? 'Your cinema design, engineering analysis and product specification are complete and saved to your Project Library.'
                : 'ADI is preparing your Technical Report, bringing together the acoustic engineering, product specification and predicted performance of your cinema.'}
            </p>
          </div>

          {(projectName || versionLabel) && (
            <div style={{ marginTop: 26 }}>
              {projectName && <div style={{ fontSize: 18, color: CHARCOAL, fontWeight: 600 }}>{projectName}</div>}
              {versionLabel && <div style={{ marginTop: 3, fontSize: 14, color: MUTED }}>{versionLabel}</div>}
            </div>
          )}

          <ol style={{ listStyle: 'none', margin: '36px auto 0', padding: 0, display: 'inline-flex', flexDirection: 'column', gap: 14, textAlign: 'left' }}>
            {steps.map((step) => {
              const active = step.state === STEP_STATE.ACTIVE || step.state === STEP_STATE.ATTENTION || step.state === STEP_STATE.FAILED;
              const done = step.state === STEP_STATE.DONE;
              return (
                <li key={step.label} aria-current={active ? 'step' : undefined}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <StepMark state={step.state} />
                    <span style={{
                      fontSize: 15,
                      color: step.state === STEP_STATE.FAILED ? FAIL : done || active ? GREEN : PENDING,
                      fontWeight: active ? 600 : 400,
                      letterSpacing: '0.01em',
                    }}
                    >
                      {step.label}
                    </span>
                  </div>
                  {step.state === STEP_STATE.ACTIVE && secondary && (
                    <div style={{ margin: '4px 0 0 32px', fontSize: 13, color: TAUPE }}>{secondary}</div>
                  )}
                </li>
              );
            })}
          </ol>

          {notice && <Notice notice={notice} tone={failed ? 'failed' : 'calm'} onRetryItem={onRetryItem} onRetryGeneric={onRetryGeneric} />}

          {showReassurance && (
            <div role="status" style={{ marginTop: 26, fontSize: 13, color: TAUPE }}>
              <div>ADI is still preparing your report.</div>
              {savingStage && <div style={{ marginTop: 2, color: MUTED }}>Keep this page open while your document is saved.</div>}
              {waitingDetail && <div style={{ marginTop: 6, color: MUTED }}>{waitingDetail}</div>}
            </div>
          )}

          <div style={{ marginTop: showReassurance ? 14 : 30, fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: MUTED, fontVariantNumeric: 'tabular-nums' }}>
            {ready ? 'Completed in' : 'Elapsed'} {formatElapsed(elapsedSeconds)}
          </div>

          {ready && onView && (
            <div style={{ marginTop: 30 }}>
              <button
                type="button"
                onClick={onView}
                style={{ ...actionButton(true), fontSize: 15, padding: '13px 34px' }}
              >
                View Technical Report
              </button>
            </div>
          )}

          {!ready && onBack && (
            <div style={{ marginTop: calm || failed ? 24 : 34 }}>
              <button
                type="button"
                onClick={onBack}
                style={{ fontFamily: BODY, fontSize: 12, color: MUTED, background: 'transparent', border: 'none', textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer' }}
              >
                Back to Project
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}