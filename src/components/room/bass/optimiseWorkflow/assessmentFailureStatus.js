// Group like failures together without mixing a rejected layout with a
// different project's completed plan that later failed verification.
const stages = new Set(["plan-save","applying","history","publishing","recalculating"]);
export function assessmentFailureStatus({failureKind, failurePhase, error}={}, timedOut=false) {
  if (timedOut) return {operation:"adi-optimisation.timeout",title:"Calculation timed out"};
  if (failureKind === "CURRENT_PLACEMENT_REJECTED" || /^Current subwoofer placement was rejected\b/.test(error || "")) {
    return {operation:"adi-optimisation.placement",title:"Subwoofer position rejected"};
  }
  const phase=stages.has(failurePhase) ? failurePhase : "assessment";
  const title=({
    applying:"Settings could not be applied",history:"Run history not saved",
    publishing:"Updated performance not published",recalculating:"Updated performance unverified"
  })[phase] || "Optimisation incomplete";
  return {operation:"adi-optimisation."+phase,title};
}

export function previousResultOnly(retained, failed, timedOut) {
  return !!(retained && (failed || timedOut));
}
