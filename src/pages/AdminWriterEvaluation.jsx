import React, { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import useWriterEvaluation from "@/components/adiWriter/useWriterEvaluation";
import EvaluationReadiness from "@/components/adiWriter/EvaluationReadiness";
import FixtureBriefing from "@/components/adiWriter/FixtureBriefing";
import RunComparisonPanel from "@/components/adiWriter/RunComparisonPanel";
import VersionDraftCard from "@/components/adiWriter/VersionDraftCard";
import ExportPanel from "@/components/adiWriter/ExportPanel";
import RevealTable from "@/components/adiWriter/RevealTable";
import ReadinessDiagnostic from "@/components/adiWriter/ReadinessDiagnostic";

/**
 * ADI-WRITER-02A. The internal commercial-writer comparison — master administrators only.
 *
 * The order of this page is the order of the judgement: what the writers will be told,
 * then the anonymous drafts, then the scores, then the anonymous export, and only then
 * the answer key. Nothing on it is reachable without the reveal except the drafts and
 * the reviewer's own input.
 */
const emptySheet = (code) => ({
  code,
  scores: {},
  disqualified: false,
  disqualification_reason: "",
  notes: "",
});

export default function AdminWriterEvaluation() {
  const evaluation = useWriterEvaluation();
  const { plan, planError, planDiagnostic, loadingPlan, round, message, busy, running, exported, reveal, fixture, fixtureId } = evaluation;

  const [sheets, setSheets] = useState({});
  const [favourite, setFavourite] = useState(null);
  const [confirmReveal, setConfirmReveal] = useState(false);
  // A round is loaded into the form once. A later save must never overwrite typing.
  const loadedRound = useRef(null);

  const criteria = plan?.scoring_criteria || [];
  const versions = round?.versions || [];
  const firstCopy = new Map();
  const duplicateOf = new Map();
  for (const v of versions) {
    if (!v.available) continue;
    const key = JSON.stringify(v.sections.map(s => s.text?.trim() || ''));
    if (firstCopy.has(key)) duplicateOf.set(v.code, firstCopy.get(key));
    else firstCopy.set(key, v.code);
  }
  const usableCandidates = (plan?.candidates || []).filter((candidate) => candidate.verification?.usable);

  useEffect(() => {
    if (!round?.round_id) {
      loadedRound.current = null;
      return;
    }
    if (loadedRound.current === round.round_id) return;
    loadedRound.current = round.round_id;
    const next = {};
    for (const version of round.versions || []) {
      const stored = (round.sheets || []).find((sheet) => sheet.code === version.code);
      next[version.code] = { ...emptySheet(version.code), ...(stored || {}), scores: { ...(stored?.scores || {}) } };
    }
    setSheets(next);
    setFavourite(round.preferred_code || null);
  }, [round?.round_id, round?.versions, round?.sheets]);

  const patchSheet = (code, patch) =>
    setSheets((previous) => ({ ...previous, [code]: { ...(previous[code] || emptySheet(code)), ...patch } }));

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold" style={{ color: "#213428", fontFamily: "Didact Gothic, sans-serif" }}>
          Writer comparison
        </h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#625143]">
          Master administrators only. An internal evaluation: no project, proposal, report or document is created or
          changed, and the Production writer is untouched.
        </p>
      </header>

      {message && (
        <div className="mb-4 rounded-md border border-[#DCDBD6] bg-[#F6F3EE] px-4 py-3 text-sm text-[#3E4349]">{message}</div>
      )}
      {planDiagnostic ? (
        <ReadinessDiagnostic
          diagnostic={planDiagnostic}
          onRetry={evaluation.refreshPlan}
          retrying={loadingPlan}
        />
      ) : planError ? (
        <div className="mb-4 rounded-md border border-[#E7C9C2] bg-[#FBEDEA] px-4 py-3 text-sm text-[#A33A2B]">{planError}</div>
      ) : null}
      {loadingPlan && !plan && <p className="text-sm text-[#8B8378]">Reading readiness…</p>}

      {plan && (
        <div className="space-y-4">
          <EvaluationReadiness plan={plan} />

          <FixtureBriefing
            fixtures={plan.fixtures || []}
            fixtureId={fixtureId}
            onChange={evaluation.setFixtureId}
            briefing={fixture?.briefing}
            summary={fixture?.summary}
            disabled={Boolean(round)}
          />

          <RunComparisonPanel
            round={round}
            canRun={evaluation.canRun}
            busy={busy}
            running={running}
            chargeableCalls={round?.chargeable_calls || 0}
            onStart={evaluation.startRound}
            onRunNext={() => round?.next_code && evaluation.runOne(round.next_code)}
            onRunAll={evaluation.runAll}
            onStop={evaluation.stop}
            versionCount={usableCandidates.length}
          />

          {versions.map((version) => (
            <VersionDraftCard
              key={version.code}
              version={version}
              duplicateOf={duplicateOf.get(version.code)}
              sheet={sheets[version.code]}
              criteria={criteria}
              onChange={(patch) => patchSheet(version.code, patch)}
              onFavourite={() => setFavourite(version.code)}
              isFavourite={favourite === version.code}
              onRetry={() => evaluation.runOne(version.code, { retry: true })}
              canRetry={!busy && running !== version.code}
              disabled={busy}
            />
          ))}

          {round && (
            <section className="rounded-lg border border-[#DCDBD6] bg-white p-5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-[#625143]">Review</h2>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <label className="text-sm text-[#3E4349]">
                  <span className="block text-[11px] uppercase tracking-[0.06em] text-[#8B8378]">Preferred version</span>
                  <select
                    value={favourite || ""}
                    disabled={busy}
                    onChange={(event) => setFavourite(event.target.value || null)}
                    className="mt-1 min-h-[40px] rounded-md border border-[#DCDBD6] bg-white px-3 text-sm text-[#213428]"
                  >
                    <option value="">Not chosen</option>
                    {versions.filter((version) => version.available).map((version) => (
                      <option key={version.code} value={version.code}>
                        {version.code}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => evaluation.saveScores(Object.values(sheets), favourite)}
                  className="min-h-[40px] bg-[#213428] text-white hover:bg-[#2A4434]"
                >
                  Save scores
                </Button>
                {!round.revealed && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setConfirmReveal(true)}
                    className="min-h-[40px]"
                  >
                    Reveal writers
                  </Button>
                )}
                <Button type="button" variant="ghost" disabled={busy} onClick={evaluation.purgeRound} className="min-h-[40px]">
                  Delete round
                </Button>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#8B8378]">
                Scores, comments and the preferred version are stored against the round and survive a refresh. The
                answer key stays on the server until you reveal it.
              </p>
            </section>
          )}

          <ExportPanel exported={exported} onExport={evaluation.exportAnonymous} busy={busy} disabled={!round} />

          {reveal ? <RevealTable reveal={reveal} scoring={round?.scoring} /> : null}
        </div>
      )}

      <Dialog open={confirmReveal} onOpenChange={setConfirmReveal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reveal the writers?</DialogTitle>
            <DialogDescription>
              This shows which candidate, provider and model each version was. It cannot be undone, and the round stays
              revealed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmReveal(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-[#213428] text-white hover:bg-[#2A4434]"
              onClick={() => {
                setConfirmReveal(false);
                evaluation.revealWriters();
              }}
            >
              Reveal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}