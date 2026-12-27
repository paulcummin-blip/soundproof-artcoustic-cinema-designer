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
 * REPORT-05D. Presentation only. The brand block is the one shared Sound Proof
 * lockup (no local styling), the headline is a deliberate two-line statement,
 * and the four stages sit on a fixed grid whose reserved message slot means the
 * screen never jumps as progress advances. Every status, tick, message and
 * action is still supplied by the caller from lifecycle signals the generation
 * page already holds. Nothing here starts, retries, stores or registers anything.
 */

import React, { useEffect, useState } from 'react';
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
import SoundProofBrandLockup from '@/components/branding/SoundProofBrandLockup';

function ReportProgressMessage({ seconds }) {
  if (seconds < 15) return <>ADI is preparing your report.</>;
  const still = seconds >= 40 ? <strong style={{ fontWeight: 700 }}>STILL</strong>
    : seconds >= 30 ? <em style={{ fontStyle: 'italic' }}>still</em> : 'still';
  return <>ADI is {still} preparing your report.</>;
}

const GREEN = '#213428';
const CHARCOAL = '#1B1A1A';
const TAUPE = '#625143';
const MUTED = '#8A8477';
const PENDING = '#C3BCA9';
const BACKGROUND = '#F6F3EE';
const RULE = '#DCD6CB';
const FAIL = '#8B4A2B';

// One vertical rhythm for the whole screen: every gap is a deliberate step, so
// the branding, headline, copy, project block, progress and actions relate to
// each other consistently in every state.
const GAP = Object.freeze({
  rule: 26,
  headline: 26,
  copy: 14,
  project: 24,
  steps: 26,
  reassurance: 18,
  timer: 14,
  action: 24,
});

// The stage grid: a fixed icon column and a fixed label column, so all four
// marks and all four labels align on the same axes and stay put.
const STEP_GRID = {
  display: 'grid',
  gridTemplateColumns: '20px minmax(0, 1fr)',
  columnGap: 14,
  alignItems: 'start',
};

// Reserved height for a stage's supplementary message. It is always present, so
// a message appearing or clearing never moves the stage below it.
const DETAIL_SLOT_HEIGHT = 18;

// The headline is two deliberate lines: the subject, then the statement, in a
// slightly smaller and lighter voice. Both stay on one line at every width.
const HEADLINE = {
  [GENERATION_MODE.WORKING]: { lead: 'Your Cinema Design', tail: 'is coming together.' },
  [GENERATION_MODE.ATTENTION]: { lead: 'Technical Report', tail: 'Preparation paused' },
  [GENERATION_MODE.PENDING]: { lead: 'Technical Report', tail: 'Confirming storage' },
  [GENERATION_MODE.READY]: { lead: 'Your Technical Report', tail: 'is ready.' },
  [GENERATION_MODE.FAILED]: { lead: 'Your Technical Report', tail: 'could not be completed.' },
};

// Supporting copy states only what the mode genuinely means. Pending, attention
// and failed states are explained by their own notice, never by process copy.
const SUPPORT = {
  [GENERATION_MODE.WORKING]: 'ADI is bringing together your acoustic engineering, product specification and predicted performance to create your Technical Report.',
  [GENERATION_MODE.READY]: 'Your cinema design, engineering analysis and product specification are complete and saved to your Project Library.',
};

const NOTICE_MAX_WIDTH = 420;
const PROGRESS_MAX_WIDTH = 480;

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
        marginTop: GAP.project,
        marginLeft: 'auto',
        marginRight: 'auto',
        maxWidth: NOTICE_MAX_WIDTH,
        textAlign: 'left',
        borderLeft: `2px solid ${failed ? FAIL : TAUPE}`,
        paddingLeft: 16,
      }}
    >
      <div style={{ fontSize: 14, color: failed ? FAIL : CHARCOAL, fontFamily: BODY, fontWeight: 600 }}>{notice.heading}</div>
      <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.6, color: failed ? FAIL : TAUPE, fontFamily: BODY, textWrap: 'pretty' }}>{notice.message}</p>
      {notice.items.map((item) => (
        <div key={item.key} style={{ marginTop: 12 }}>
          {item.message && item.message !== notice.message && (
            <p style={{ margin: '0 0 8px', fontSize: 13, lineHeight: 1.6, color: failed ? FAIL : TAUPE, fontFamily: BODY, textWrap: 'pretty' }}>{item.message}</p>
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
  clock = null,
  projectName = null,
  versionLabel = null,
  waitingDetail = null,
  onRetryItem = null,
  onRetryGeneric = null,
  onBack = null,
  onView = null,
}) {
  const ready = mode === GENERATION_MODE.READY;
  const failed = mode === GENERATION_MODE.FAILED;

  // REPORT-06: this screen keeps its own one-second tick. It is portaled into
  // document.body, outside the report composition, so a tick repaints the clock
  // and this screen alone — never the mounted report, and never the capture
  // running underneath it. What it shows is the real elapsed time, read from the
  // clock at the moment it paints: nothing catches up and nothing is simulated.
  const needsAction = mode === GENERATION_MODE.ATTENTION;
  const ticking = Boolean(clock) && clock.running !== false && !ready && !failed && !needsAction;
  const [, setTick] = useState(0);
  const [designHeading, setDesignHeading] = useState(null);
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setInterval(() => setTick((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, [ticking]);

  if (typeof document === 'undefined') return null;

  const working = mode === GENERATION_MODE.WORKING;
  const liveElapsedSeconds = clock ? clock.getElapsedSeconds() : elapsedSeconds;
  const liveStageSeconds = clock ? clock.getStageSeconds() : stageSeconds;
  const headline = HEADLINE[mode] || HEADLINE[GENERATION_MODE.WORKING];
  const support = SUPPORT[mode] || null;
  const showReassurance = working && liveStageSeconds >= REASSURANCE_AFTER_SECONDS;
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
      <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
        <div style={{ width: '100%', maxWidth: 520, textAlign: 'center' }}>
          {/* The one shared Sound Proof brand block — the same component, and the
              same styling, as the main menu. It is shown in every state of this
              screen, so the screen never changes identity. */}
          <SoundProofBrandLockup matchWidthTo={working ? designHeading : null} />

          <div style={{ width: 44, height: 1, background: RULE, margin: `${GAP.rule}px auto 0` }} />

          <div role="status" aria-live="polite">
            <h1
              style={{
                margin: `${GAP.headline}px 0 0`,
                fontFamily: HEADING,
                fontSize: 'clamp(24px, 5.6vw, 32px)',
                lineHeight: 1.18,
                fontWeight: 300,
                color: GREEN,
                letterSpacing: '0.005em',
                whiteSpace: 'nowrap',
              }}
            >
              <span ref={setDesignHeading} style={{ display: 'inline-block' }}>{headline.lead}</span>
            </h1>
            <div
              style={{
                marginTop: 4,
                fontFamily: HEADING,
                fontSize: 'clamp(19px, 4.4vw, 25px)',
                lineHeight: 1.24,
                fontWeight: 300,
                color: TAUPE,
                letterSpacing: '0.005em',
                whiteSpace: 'nowrap',
              }}
            >
              {headline.tail}
            </div>

            {support && (
              <p
                style={{
                  margin: `${GAP.copy}px auto 0`,
                  maxWidth: PROGRESS_MAX_WIDTH,
                  fontSize: 15,
                  lineHeight: 1.65,
                  color: TAUPE,
                  textWrap: 'balance',
                }}
              >
                {support}
              </p>
            )}
          </div>

          {(projectName || versionLabel) && (
            <div style={{ marginTop: GAP.project }}>
              {projectName && (
                <div style={{ fontSize: 17, color: CHARCOAL, fontWeight: 600, lineHeight: 1.3 }}>{projectName}</div>
              )}
              {versionLabel && (
                <div style={{ marginTop: 3, fontSize: 13, color: MUTED, lineHeight: 1.4 }}>{versionLabel}</div>
              )}
            </div>
          )}

          {!needsAction && <ol
            style={{
              listStyle: 'none',
              margin: `${GAP.steps}px auto 0`,
              padding: 0,
              width: '100%',
              maxWidth: PROGRESS_MAX_WIDTH,
              textAlign: 'left',
            }}
          >
            {steps.map((step, index) => {
              const active = step.state === STEP_STATE.ACTIVE || step.state === STEP_STATE.ATTENTION || step.state === STEP_STATE.FAILED;
              const done = step.state === STEP_STATE.DONE;
              const detail = step.state === STEP_STATE.ACTIVE ? secondary : null;
              return (
                <li
                  key={step.label}
                  aria-current={active ? 'step' : undefined}
                  style={{ ...STEP_GRID, paddingTop: index === 0 ? 0 : 10 }}
                >
                  <span style={{ height: 22, display: 'inline-flex', alignItems: 'center' }}>
                    <StepMark state={step.state} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span
                      style={{
                        display: 'block',
                        lineHeight: '22px',
                        fontSize: 15,
                        color: step.state === STEP_STATE.FAILED ? FAIL : done || active ? GREEN : PENDING,
                        fontWeight: active ? 600 : 400,
                        letterSpacing: '0.01em',
                      }}
                    >
                      {step.label}
                    </span>
                    {/* Reserved, always-present message slot: a message appearing
                        or clearing never moves the stages beneath it. */}
                    <span
                      style={{
                        display: 'block',
                        height: DETAIL_SLOT_HEIGHT,
                        lineHeight: `${DETAIL_SLOT_HEIGHT}px`,
                        fontSize: 13,
                        color: TAUPE,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {detail || ''}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>}

          {notice && <Notice notice={notice} tone={failed || needsAction ? 'failed' : 'calm'} onRetryItem={onRetryItem} onRetryGeneric={onRetryGeneric} />}

          {/* Reserved reassurance band: the elapsed timer and the actions below
              keep their exact position whether or not this text is showing. */}
          {!needsAction && <div role="status" style={{ minHeight: 34, marginTop: GAP.reassurance, fontSize: 13, lineHeight: 1.6, color: MUTED }}>
            {working && <div style={{ color: TAUPE }}>
              <ReportProgressMessage seconds={liveElapsedSeconds} />
            </div>}
            {showReassurance && (
              <>
                {savingStage && <div>Keep this page open while your document is saved.</div>}
                {waitingDetail && <div>{waitingDetail}</div>}
              </>
            )}
          </div>}

          {!needsAction && <div
            style={{
              marginTop: GAP.timer,
              fontSize: 12,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: MUTED,
              fontVariantNumeric: 'tabular-nums',
              fontFeatureSettings: '"tnum"',
            }}
          >
            {ready ? 'Completed in' : 'Elapsed'} {formatElapsed(liveElapsedSeconds)}
          </div>}

          {ready && onView && (
            <div style={{ marginTop: GAP.action }}>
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
            <div style={{ marginTop: GAP.action }}>
              <button
                type="button"
                onClick={onBack}
                style={{ fontFamily: BODY, fontSize: needsAction ? 15 : 12, padding: needsAction ? '12px 18px' : undefined, color: needsAction ? GREEN : MUTED, background: 'transparent', border: 'none', textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer' }}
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