// Opening a panel is a view action. It must not arm a save while restored
// engineering values are still being normalised.
export function shouldArmDesignAutosave(event) {
  return !event?.target?.closest?.("[data-design-view-control]");
}
