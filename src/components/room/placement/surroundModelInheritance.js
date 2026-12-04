// surroundModelInheritance.js
// ---------------------------------------------------------------------------
// SPEAKER-01: a configuration change that introduces additional surround
// channels gives those channels the existing Surround Model (All) at once, so
// the user never has to reselect the model to make them appear.
//
// Pure: no React, no state writes, no placement physics. Positions are produced
// afterwards by the existing placement authority (resetSurroundPositions).
//
// Rules:
//  - Only roles NEWLY introduced by the layout change inherit the model.
//  - A retained role keeps its own model and position untouched (overrides stay).
//  - With no valid global model, nothing is created or assigned: the
//    legitimate unassigned state is preserved.
//  - Roles the new layout no longer requires are removed so they cannot stay
//    active in the drawing or the engineering counts.
// ---------------------------------------------------------------------------

export const SURROUND_BED_ROLES = ["SL", "SR", "SBL", "SBR", "LW", "RW"];
const GROUP_OF = { SL: "side", SR: "side", SBL: "rear", SBR: "rear", LW: "wide", RW: "wide" };

export function isValidModel(model) {
  const s = String(model ?? "").trim().toLowerCase();
  return !!s && s !== "off" && s !== "none";
}

/** The model a newly introduced role inherits: its group override, else the global model. */
export function resolveInheritedSurroundModel(role, config) {
  const master = config?.value?.master;
  if (!isValidModel(master)) return null;
  const group = GROUP_OF[role];
  if (group && config?.override?.[group] && isValidModel(config?.value?.[group])) {
    return config.value[group];
  }
  return master;
}

const upper = (value) => String(value ?? "").trim().toUpperCase();

/**
 * @param {object}   args
 * @param {Array}    args.speakers      current placed speakers
 * @param {Set}      args.prevAllowed   surround roles required before the change
 * @param {Set}      args.allowed       surround roles required after the change
 * @param {object}   args.config        { value:{master,side,rear,wide}, override:{...} }
 * @param {Function} [args.canon]       canonical-role resolver
 * @returns {{ speakers: Array, changed: boolean, added: string[], removed: string[] }}
 */
export function applyLayoutChangeInheritance({ speakers, prevAllowed, allowed, config, canon = upper }) {
  const list = Array.isArray(speakers) ? speakers : [];
  const required = (set, role) => set instanceof Set && set.has(role);
  const removed = SURROUND_BED_ROLES.filter((r) => required(prevAllowed, r) && !required(allowed, r));
  const added = SURROUND_BED_ROLES.filter((r) => required(allowed, r) && !required(prevAllowed, r));

  let changed = false;
  let next = list;

  if (removed.length) {
    const gone = new Set(removed);
    const kept = list.filter((s) => !gone.has(canon(s?.role)));
    if (kept.length !== list.length) { next = kept; changed = true; }
  }

  const byRole = new Map(next.map((s) => [canon(s?.role), s]));
  const appended = [];
  const assigned = new Map();
  for (const role of added) {
    const model = resolveInheritedSurroundModel(role, config);
    if (!model) continue; // no global model: keep the legitimate unassigned state
    const existing = byRole.get(role);
    if (!existing) {
      appended.push({
        id: role, role, label: role, model, position: null,
        rotation: { x: 0, y: 0, z: 0 }, draggable: true,
      });
    } else if (!isValidModel(existing.model)) {
      assigned.set(role, { ...existing, model });
    }
  }
  if (assigned.size || appended.length) {
    next = next.map((s) => assigned.get(canon(s?.role)) ?? s).concat(appended);
    changed = true;
  }
  return { speakers: next, changed, added, removed };
}

/**
 * System Health outcome check. Returns the required roles that are missing (or
 * were just introduced yet left unassigned) although a valid model is already
 * selected. Roles that are intentionally unassigned because no model has been
 * selected are never reported.
 */
export function findMissingRequiredRoles({ speakers, required, introduced, modelFor, canon = upper }) {
  const present = new Map((Array.isArray(speakers) ? speakers : []).map((s) => [canon(s?.role), s]));
  const missing = [];
  for (const role of required || []) {
    if (!modelFor(role)) continue; // no valid model selected: legitimately unassigned
    const speaker = present.get(role);
    if (!speaker) missing.push(role);
    else if (introduced?.has(role) && !isValidModel(speaker.model)) missing.push(role);
  }
  return missing;
}