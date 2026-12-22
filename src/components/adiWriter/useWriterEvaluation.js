import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";

/**
 * useWriterEvaluation
 * -------------------
 * ADI-WRITER-02A. The browser side of the internal writer comparison.
 *
 * It holds no answer key and can produce none: the server returns blinded versions
 * until the reveal action is called, and this hook only ever displays what it was
 * given. A round is resumed from the URL, so a refresh, a timeout or a closed tab
 * reopens the same versions in the same order.
 *
 * Generation is one candidate per request, in sequence, so the reviewer watches each
 * version arrive, a failed version costs only itself, and a retry regenerates only
 * that one.
 */

const FUNCTION = "runWriterEvaluation";

function readRoundFromUrl() {
  try {
    return new URLSearchParams(window.location.search).get("round");
  } catch {
    return null;
  }
}

function writeRoundToUrl(roundId) {
  try {
    const url = new URL(window.location.href);
    if (roundId) url.searchParams.set("round", roundId);
    else url.searchParams.delete("round");
    window.history.replaceState({}, "", url.toString());
  } catch {
    // A URL that cannot be updated never blocks the comparison itself.
  }
}

export default function useWriterEvaluation() {
  const [plan, setPlan] = useState(null);
  const [planError, setPlanError] = useState(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [fixtureId, setFixtureId] = useState("osprey-house");
  const [round, setRound] = useState(null);
  const [running, setRunning] = useState(null);
  // A ref, not state: the stop has to be read by a loop that is already running.
  const stopRef = useRef(false);
  const [message, setMessage] = useState(null);
  const [reveal, setReveal] = useState(null);
  const [exported, setExported] = useState(null);
  const [busy, setBusy] = useState(false);

  const invoke = useCallback(async (payload) => {
    const response = await base44.functions.invoke(FUNCTION, payload);
    const data = response?.data ?? response ?? {};
    if (data?.error) throw new Error(data.error);
    return data;
  }, []);

  const refreshPlan = useCallback(async () => {
    setLoadingPlan(true);
    setPlanError(null);
    try {
      const data = await invoke({ action: "plan" });
      setPlan(data);
      const verified = (data.fixtures || []).find((entry) => entry.provenance === "verified");
      if (verified?.id) setFixtureId((current) => (data.fixtures.some((entry) => entry.id === current) ? current : verified.id));
    } catch (error) {
      setPlanError(error?.message || "The comparison readiness could not be read.");
    } finally {
      setLoadingPlan(false);
    }
  }, [invoke]);

  const openRound = useCallback(async (roundId) => {
    if (!roundId) return;
    try {
      const data = await invoke({ action: "round", round_id: roundId });
      setRound(data.round || null);
      setReveal(data.reveal || null);
      setFixtureId(data.round?.fixture_id || "osprey-house");
    } catch (error) {
      setMessage(error?.message || "That comparison round could not be opened.");
      writeRoundToUrl(null);
    }
  }, [invoke]);

  useEffect(() => {
    refreshPlan();
    const existing = readRoundFromUrl();
    if (existing) openRound(existing);
  }, [refreshPlan, openRound]);

  const startRound = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    setReveal(null);
    setExported(null);
    try {
      const data = await invoke({ action: "start", fixture_id: fixtureId });
      setRound(data.round || null);
      writeRoundToUrl(data.round?.round_id || null);
      return data.round || null;
    } catch (error) {
      setMessage(error?.message || "The comparison round could not be started.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [invoke, fixtureId]);

  const runOne = useCallback(async (code, { retry = false } = {}) => {
    if (!round?.round_id) return null;
    setRunning(code);
    setMessage(null);
    try {
      const data = await invoke({ action: "run_candidate", round_id: round.round_id, code, retry });
      setRound(data.round || null);
      return data.round || null;
    } catch (error) {
      setMessage(error?.message || `Version ${code.replace('Version ', '')} could not be generated.`);
      return null;
    } finally {
      setRunning(null);
    }
  }, [invoke, round?.round_id]);

  /**
   * Generate every version that has not been produced yet, one at a time. A version
   * that fails is left for the reviewer to retry; the rest of the round continues.
   */
  const runAll = useCallback(async () => {
    if (!round?.round_id) return;
    stopRef.current = false;
    setBusy(true);
    let current = round;
    // A bounded loop: six candidates plus a retry each is the most this can ever do.
    for (let step = 0; step < 14; step += 1) {
      if (stopRef.current) break;
      const next = current?.next_code;
      if (!next) break;
      const updated = await runOne(next);
      if (!updated) break;
      current = updated;
      if (updated.next_code === next) break; // the same version did not settle: stop rather than loop
    }
    setBusy(false);
  }, [round, runOne]);

  const saveScores = useCallback(async (sheets, preferredCode) => {
    if (!round?.round_id) return;
    setBusy(true);
    try {
      const data = await invoke({
        action: "score",
        round_id: round.round_id,
        sheets,
        preferred_code: preferredCode || null,
      });
      setRound(data.round || null);
      setMessage(
        data.incomplete_sheets?.length
          ? `${data.incomplete_sheets.length} version(s) are not fully scored yet.`
          : "Scores saved.",
      );
      return data.round || null;
    } catch (error) {
      setMessage(error?.message || "The scores could not be saved.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [invoke, round?.round_id]);

  const exportAnonymous = useCallback(async () => {
    if (!round?.round_id) return null;
    setBusy(true);
    try {
      const data = await invoke({ action: "export", round_id: round.round_id });
      setExported({ filename: data.filename, text: data.text, versions: data.versions_included });
      return data;
    } catch (error) {
      setMessage(error?.message || "The anonymous drafts could not be exported.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [invoke, round?.round_id]);

  const revealWriters = useCallback(async () => {
    if (!round?.round_id) return null;
    setBusy(true);
    try {
      const data = await invoke({ action: "reveal", round_id: round.round_id });
      setReveal(data.reveal || []);
      setRound((current) => (current ? { ...current, revealed: true, status: "revealed" } : current));
      return data;
    } catch (error) {
      setMessage(error?.message || "The writers could not be revealed.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [invoke, round?.round_id]);

  const purgeRound = useCallback(async () => {
    if (!round?.round_id) return;
    setBusy(true);
    try {
      await invoke({ action: "purge", round_id: round.round_id });
      setRound(null);
      setReveal(null);
      setExported(null);
      writeRoundToUrl(null);
      setMessage("Comparison deleted.");
    } catch (error) {
      setMessage(error?.message || "The comparison could not be deleted.");
    } finally {
      setBusy(false);
    }
  }, [invoke, round?.round_id]);

  const fixture = useMemo(
    () => (plan?.fixtures || []).find((entry) => entry.id === fixtureId) || null,
    [plan, fixtureId],
  );

  const canRun = useMemo(() => {
    const usable = (plan?.candidates || []).filter((candidate) => candidate.verification?.usable);
    return usable.length >= 2;
  }, [plan]);

  return {
    plan,
    planError,
    loadingPlan,
    fixtureId,
    setFixtureId,
    fixture,
    round,
    running,
    busy,
    message,
    setMessage,
    reveal,
    exported,
    canRun,
    startRound,
    runOne,
    runAll,
    stop: () => { stopRef.current = true; },
    saveScores,
    exportAnonymous,
    revealWriters,
    purgeRound,
    refreshPlan,
    openRound,
  };
}