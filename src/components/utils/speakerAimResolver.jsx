/**
 * speakerAimResolver.js
 * SINGLE SOURCE OF TRUTH for surround speaker aim / yaw resolution.
 *
 * Both the plan-view render path (rvAiming.js / getPlanAimDeg) and the
 * RP22 P17 calculation path (rp22HfOffAxis.js / getEffectiveYawDeg) must
 * call this function so they always return identical yaw for the same speaker.
 *
 * Priority order:
 *   1. Manual rotation — ONLY respected when positionSource === 'user'
 *      (auto-rebuilt / hydrated speakers must never inherit stale rotation)
 *   2. Aim-at-MLP toggles from appState
 *   3. Role-based defaults
 *      - SBL / SBR  → wall-flat 180° (rear wall faces screen); aim toggle → RSP
 *      - SL  / SR   → wall-flat (-90 / +90)  (left/right wall faces room interior)
 *      - LW  / RW   → wall-flat (-90 / +90)
 */

// The ONE role authority for the two physical centre cabinets of the dual-centre
// front stage.
import { isCentreCabinetRole } from '@/components/utils/frontStageModeAuthority';

// 0° = +Y (into room), clockwise positive, range −180..+180
// Matches yawFromToPlan convention in rp22HfOffAxis.js
function _yawFromTo(from, to) {
  if (!from || !to) return null;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  return -(Math.atan2(dx, dy) * 180) / Math.PI;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * @param {object}   speaker            - The placed speaker object
 * @param {{x,y}|null} mlpPos           - Current MLP / RSP position
 * @param {object}   appState           - AppState slice (needs aim toggle booleans)
 * @param {function} [getCanonicalRole] - Optional role normaliser
 * @returns {number} yaw in degrees (−180..+180)
 */
export function resolveSpeakerYaw({ speaker, mlpPos, appState, getCanonicalRole }) {
  if (!speaker) return 0;

  const rawRole = String(speaker.role || '').trim().toUpperCase();
  const canon = getCanonicalRole ? String(getCanonicalRole(rawRole)).trim().toUpperCase() : rawRole;

  const pos = speaker.position || speaker;
  const hasValidMlp = mlpPos && isNum(mlpPos.x) && isNum(mlpPos.y);

  // ─── Role booleans ────────────────────────────────────────────────────────
  const isFW   = canon === 'LW'  || canon === 'RW';
  const isSide = canon === 'SL'  || canon === 'SR'  || /^SL\d+$/.test(canon) || /^SR\d+$/.test(canon);
  const isRear = canon === 'SBL' || canon === 'SBR';

  // ─── 0. Dual-centre centre cabinets (FCL / FCR) ───────────────────────────
  // The two physical cabinets of the "TV with dual centre speakers" stage carry
  // ONE centre channel. Each cabinet is aimed INDEPENDENTLY from its own
  // acoustic centre, so a mirrored pair converges on the RSP with equal and
  // opposite angles — never rotated as one rigid group. The pair's stored
  // preference decides; the angle is resolved live every time, so moving either
  // cabinet or the RSP updates both. Straight ahead (the default) is exactly 0°.
  if (isCentreCabinetRole(canon)) {
    if (speaker.aimAtRsp === true && hasValidMlp) return _yawFromTo(pos, mlpPos) ?? 0;
    return 0;
  }

  // ─── 1. Manual rotation (ONLY when user explicitly placed the speaker) ────
  // NOTE: rotation?.y is intentionally excluded — it is often a default { x:0, y:0, z:0 }
  // object field and is not reliable evidence of intentional manual aim.
  // Only standalone yaw / rotationDeg / rotation_deg fields are trusted.
  if (speaker.positionSource === 'user') {
    if (isNum(speaker.yaw))          return Number(speaker.yaw);
    if (isNum(speaker.rotationDeg))  return Number(speaker.rotationDeg);
    if (isNum(speaker.rotation_deg)) return Number(speaker.rotation_deg);
    // Fall through to role-based defaults if no real manual aim field exists
  }

  // ─── 2. Aim-at-MLP toggles ────────────────────────────────────────────────
  const aimFW   = !!appState?.aimFrontWidesAtMLP;
  const aimSide = !!appState?.aimSideSurroundsAtMLP;
  const aimRear = !!appState?.aimRearSurroundsAtMLP;

  if (isFW   && aimFW   && hasValidMlp) return _yawFromTo(pos, mlpPos) ?? 0;
  if (isSide && aimSide && hasValidMlp) return _yawFromTo(pos, mlpPos) ?? 0;
  if (isRear && aimRear && hasValidMlp) return _yawFromTo(pos, mlpPos) ?? 0;

  // ─── 3. Role-based defaults ───────────────────────────────────────────────

  // Rear surrounds: flat to rear wall — front face points toward the screen (-Y = 180°).
  // Aim toggle ON → face the RSP directly (azimuth from speaker to RSP, no 180° offset).
  if (isRear) {
    if (aimRear && hasValidMlp) {
      const y = _yawFromTo(pos, mlpPos);
      return isNum(y) ? y : 180;
    }
    return 180;
  }

  // Side surrounds: wall-flat by default, but rear-wall-mounted if on the back wall
  if (isSide) {
    // Detect rear-wall mounting via explicit flag stamped by the drag solver (nextMode === 'back')
    const isOnRearWall = speaker.isOnRearWall === true;

    if (isOnRearWall) {
      // Long edge against rear wall — front face points toward the screen (-Y = 180°).
      // Reuse aimRear toggle so the same MLP-aim UI controls both SBL/SBR and rear-mounted SL/SR.
      if (aimRear && hasValidMlp) return _yawFromTo(pos, mlpPos) ?? 180;
      return 180;
    }

    // On side wall: front face points into the room interior.
    // Left-wall speakers (SL) face +X = -90°; right-wall speakers (SR) face -X = +90°.
    if (canon === 'SL' || /^SL\d+$/.test(canon)) return -90;
    if (canon === 'SR' || /^SR\d+$/.test(canon)) return  90;
    return 0;
  }

  // Front Wides: wall-flat
  if (isFW) {
    return canon === 'LW' ? -90 : 90;
  }

  return 0;
}

/**
 * The design's LCR aim for ONE front cabinet — the single LCR yaw authority.
 *
 * Flat aim is exactly 0°: a front stage saved flat stays square to the screen.
 * Angled aim is the yaw from that cabinet to the reference seat, using the same
 * maths the System Designer's plan, the P17 engine, the CAD export and P7 use.
 *
 * Every report consumer resolves FL / FR through this, so a page can never draw
 * a front pair straight while the authoritative design has it angled.
 *
 * @param {{ speaker?: object, mlpPos?: {x,y}|null, lcrAimMode?: string|null }} input
 * @returns {number} yaw in degrees
 */
export function resolveLcrYawDeg({ speaker, mlpPos, lcrAimMode } = {}) {
  if (String(lcrAimMode || 'flat').trim().toLowerCase() !== 'angled') return 0;
  const pos = speaker?.position || speaker;
  if (!pos || !mlpPos) return 0;
  if (!isNum(pos.x) || !isNum(pos.y) || !isNum(mlpPos.x) || !isNum(mlpPos.y)) return 0;
  // `+ 0` normalises a negative zero (a cabinet exactly at the reference seat)
  // to a plain 0°, so a legitimate zero stays a zero everywhere downstream.
  return (_yawFromTo(pos, mlpPos) ?? 0) + 0;
}