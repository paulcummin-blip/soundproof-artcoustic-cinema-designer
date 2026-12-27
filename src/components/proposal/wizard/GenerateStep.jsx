import React from 'react';
import { Loader2 } from 'lucide-react';

// Generation includes all automatic checks. Only a terminal, safe-to-repeat
// operation can offer a service retry. Never prompt the user to repair copy.
export const GENERATION_PHASE = Object.freeze({
  PREPARING: 'Generating proposal',
  WRITING: 'Writing sections',
  OPENING: 'Opening editor',
  READY: 'Proposal ready',
  FAILED: 'Generation failed',
});

/** The line shown under each phase, in the designer's terms. */
const PHASE_DETAIL = Object.freeze({
  [GENERATION_PHASE.PREPARING]: 'We’re checking your design and brief.',
  [GENERATION_PHASE.WRITING]: 'We’re writing your proposal and checking it against your design.',
  [GENERATION_PHASE.OPENING]: 'We’re preparing the pages for you to review.',
  [GENERATION_PHASE.READY]: 'The proposal is complete. Opening the editor.',
  [GENERATION_PHASE.FAILED]: 'Your project, design information and selections are all safe. Try again whenever you are ready.',
});

const STEPS = [
  GENERATION_PHASE.PREPARING,
  GENERATION_PHASE.WRITING,
  GENERATION_PHASE.OPENING,
  GENERATION_PHASE.READY,
];

export default function GenerateStep({
  phase = GENERATION_PHASE.PREPARING,
  error,
  onRetry,
  onBack,
  backLabel = 'Back',
  incidentReference = null,
  incidentRecorded = false,
  recoveryAvailable = false,
}) {
  const [started] = React.useState(() => Date.now());
  const [seconds,setSeconds] = React.useState(0);
  const finished = Boolean(error) || phase === GENERATION_PHASE.READY || phase === GENERATION_PHASE.FAILED;
  React.useEffect(() => {
    if (finished) return;
    const timer = setInterval(() => setSeconds(Math.max(0, Math.floor((Date.now()-started)/1000))), 1000);
    return () => clearInterval(timer);
  }, [finished, started]);

  if (error || phase === GENERATION_PHASE.FAILED) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <h3
          className="text-xl font-normal text-[#1A1A1A] tracking-tight"
          style={{ fontFamily: 'Didact Gothic, sans-serif' }}
        >
          {GENERATION_PHASE.FAILED}
        </h3>
        <p role="alert" className="text-sm text-[#8A3A3A] mt-3 mb-2 max-w-md">{error || "ADI could not finish this proposal."}</p>
        {!error && <p className="text-sm text-[#8A8477] mb-4 max-w-md">{PHASE_DETAIL[GENERATION_PHASE.FAILED]}</p>}

        {incidentRecorded && incidentReference && (
          <p className="text-xs text-[#625143] mb-6 max-w-md">
            Incident {incidentReference} has been reported for investigation.
          </p>
        )}
        {!incidentRecorded && (
          <p className="text-xs text-[#8A8477] mb-6 max-w-md">
            The issue could not be automatically reported. Please try again or contact support if it persists.
          </p>
        )}

        <div className="flex items-center gap-4">
          {recoveryAvailable && onRetry && (
            <button onClick={onRetry} className="px-6 py-2.5 text-xs uppercase tracking-[0.14em] text-white bg-[#213428] hover:bg-[#3E4349]">
              Try again
            </button>
          )}
          <button
            onClick={onBack}
            className="px-5 py-2.5 text-xs uppercase tracking-[0.14em] text-[#625143] hover:text-[#1A1A1A] transition-colors"
          >
            {backLabel}
          </button>
        </div>
      </div>
    );
  }

  const activeIndex = Math.max(0, STEPS.indexOf(phase));

  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <Loader2 className="w-5 h-5 text-[#213428] animate-spin mb-6" />
      <h3
        className="text-xl font-normal text-[#1A1A1A] tracking-tight"
        style={{ fontFamily: 'Didact Gothic, sans-serif' }}
      >
        <span role="status">{phase}</span>
      </h3>
      <p className="text-sm text-[#8A8477] mt-3 max-w-md">{PHASE_DETAIL[phase] || PHASE_DETAIL[GENERATION_PHASE.PREPARING]}</p>
      <p role="timer" aria-live="off" className="mt-3 text-sm tabular-nums text-[#625143]">
        {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}
      </p>
      {seconds >= 75 && phase === GENERATION_PHASE.WRITING && (
        <p role="status" className="text-sm text-[#625143] mt-3 max-w-md">
          We’re still working on your proposal. It will open here when it’s ready.
        </p>
      )}
      <ol className="mt-8 space-y-2 text-left">
        {STEPS.map((step, index) => (
          <li
            key={step}
            className={`text-xs uppercase tracking-[0.14em] ${index <= activeIndex ? 'text-[#213428]' : 'text-[#C3BCA9]'}`}
          >
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}