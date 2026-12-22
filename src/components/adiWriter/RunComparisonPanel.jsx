import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * RunComparisonPanel
 * ------------------
 * The only place a chargeable request can start, and it never starts by itself.
 *
 * Before a round exists it asks for explicit confirmation, stating how many versions
 * will be written. Once the round is running it offers one version at a time, or the
 * remaining versions in sequence, and a stop that takes effect before the next one.
 */
export default function RunComparisonPanel({
  round,
  canRun,
  busy,
  running,
  chargeableCalls,
  onStart,
  onRunAll,
  onRunNext,
  onStop,
  versionCount,
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (!round) {
    return (
      <section className="rounded-lg border border-[#DCDBD6] bg-white p-5">
        <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-[#625143]">Run the comparison</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#3E4349]">
          {versionCount} independent drafts of the same six-section narrative will be written from this cinema&rsquo;s verified
          evidence, then reviewed blind. The order is fixed and randomised before the first word exists.
        </p>
        <div className="mt-4">
          <Button
            type="button"
            disabled={!canRun || busy}
            onClick={() => setConfirmOpen(true)}
            className="min-h-[44px] bg-[#213428] px-5 text-white hover:bg-[#2A4434]"
          >
            Run blind comparison
          </Button>
          {!canRun && <span className="ml-3 text-xs text-[#A33A2B]">At least two candidates must be ready.</span>}
        </div>

        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Start the blind comparison?</DialogTitle>
              <DialogDescription>
                This fixes the anonymous order and makes {versionCount} chargeable provider requests, one per
                version, as each is run. No document, proposal or project is created or changed.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-[#213428] text-white hover:bg-[#2A4434]"
                onClick={() => {
                  setConfirmOpen(false);
                  onStart();
                }}
              >
                Start comparison
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    );
  }

  const progress = round.progress || { total: 0, complete: 0, failed: 0, pending: 0, running: 0 };
  const percent = progress.total > 0 ? Math.round((progress.complete / progress.total) * 100) : 0;
  const blocked = !round.next_code && progress.pending > 0 && !progress.running && !running;

  return (
    <section className="rounded-lg border border-[#DCDBD6] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-[#625143]">{blocked ? "Waiting for a valid draft" : running ? "Generating" : "Comparison progress"}</h2>
          {blocked && <p className="text-sm">Pending versions need a successful earlier draft. Retry the failed versions below to continue.</p>}
          <p className="mt-1 text-sm text-[#3E4349]">
            {progress.complete} of {progress.total} versions written
            {progress.failed > 0 ? ` · ${progress.failed} not produced` : ""}
            {chargeableCalls ? ` · ${chargeableCalls} provider requests` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={busy || !round.next_code}
            onClick={onRunNext}
            className="min-h-[40px] bg-[#213428] text-white hover:bg-[#2A4434]"
          >
            {round.next_code ? `Run ${round.next_code}` : blocked ? "Waiting for drafts" : progress.failed ? "Review failed versions" : "All versions run"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !round.next_code}
            onClick={onRunAll}
            className="min-h-[40px]"
          >
            Run the rest
          </Button>
          <Button type="button" variant="ghost" disabled={!running} onClick={onStop} className="min-h-[40px]">
            Stop
          </Button>
        </div>
      </div>
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[#ECEAE5]">
        <div className="h-full rounded-full bg-[#213428] transition-all" style={{ width: `${percent}%` }} />
      </div>
    </section>
  );
}