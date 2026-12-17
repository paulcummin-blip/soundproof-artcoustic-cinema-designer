/**
 * minimumSystemCompleteness
 * -------------------------
 * Pure check: does the design contain a complete, valid 5.1-or-greater SYSTEM
 * (installed products, not just a selected Dolby layout)?
 *
 * Required:
 *   - Left, Centre and Right loudspeakers (or an installed integrated LCR, or a
 *     complete installed dual-centre pair carrying the centre channel)
 *   - Left AND Right surround loudspeakers (side or rear pair)
 *   - at least one installed subwoofer
 *   - room dimensions and at least one seat
 *
 * Atmos / overhead loudspeakers are never required here. This module only
 * reads the design; it calculates nothing acoustic and publishes nothing.
 * It uses the same installed-model and role authorities the ASDR minimum-system
 * gate and missing-system-items helper use.
 */

import { getCanonicalRole } from '@/components/utils/surroundRoleMap';
import { isCentreCabinetRole, hasInstalledModel } from '@/components/utils/frontStageModeAuthority';
import { isIntegratedLcrSpeaker } from '../../../shared/channelArchitecture.js';
import { getSpeakerModelMeta } from '@/components/models/speakers/registry';

const installed = (s) =>
  Number.isFinite(s?.position?.x) && Number.isFinite(s?.position?.y) && hasInstalledModel(s?.model);

const positive = (value) => Number(value) > 0;

export function resolveMinimumSystem({
  placedSpeakers = [],
  subwooferInstances = [],
  subwoofers = [],
  roomDims = null,
  seatingPositions = [],
} = {}) {
  const roles = new Set();
  let integratedLcr = false;
  for (const speaker of Array.isArray(placedSpeakers) ? placedSpeakers : []) {
    if (!installed(speaker)) continue;
    const role = getCanonicalRole(speaker?.role);
    roles.add(role);
    if (role === 'FC') {
      const meta = getSpeakerModelMeta(speaker.model);
      if (isIntegratedLcrSpeaker(speaker, meta)) integratedLcr = true;
    }
  }
  const dualCentre = [...roles].filter((role) => isCentreCabinetRole(role)).length === 2;
  const hasCentre = roles.has('FC') || dualCentre;

  const hasLcr = integratedLcr || (roles.has('FL') && hasCentre && roles.has('FR'));
  const hasSurrounds = (roles.has('SL') && roles.has('SR')) || (roles.has('SBL') && roles.has('SBR'));

  const instances = Array.isArray(subwooferInstances) ? subwooferInstances : [];
  const legacy = Array.isArray(subwoofers) ? subwoofers : [];
  // The bass design is complete only when EVERY installed subwoofer is a
  // selected product — the same rule the bass assessment applies before it runs.
  const installedSubs = (instances.length > 0 ? instances : legacy)
    .filter((item) => item && item.enabled !== false);
  const hasSubwoofer = installedSubs.length > 0
    && installedSubs.every((item) => hasInstalledModel(item.model));

  const hasRoom = positive(roomDims?.widthM) && positive(roomDims?.lengthM) && positive(roomDims?.heightM);
  const hasSeating = (Array.isArray(seatingPositions) ? seatingPositions : [])
    .some((seat) => Number.isFinite(Number(seat?.x)) && Number.isFinite(Number(seat?.y)));

  return {
    complete: hasLcr && hasSurrounds && hasSubwoofer && hasRoom && hasSeating,
    hasLcr,
    hasSurrounds,
    hasSubwoofer,
    hasRoom,
    hasSeating,
  };
}

export default resolveMinimumSystem;