// Temporary release hold. Change only through a reviewed backend deployment.
export const rsCommercialReleaseOpen = false;
export const rsCommercialReleaseMessage = 'Richer Sounds commercial administration is temporarily awaiting final activation checks.';

export function rsCommercialReleaseBlocked() {
  return Response.json({
    status: 'RS_COMMERCIAL_RELEASE_CLOSED',
    error: 'RS_COMMERCIAL_RELEASE_CLOSED',
    message: rsCommercialReleaseMessage,
  }, { status: 423 });
}

export function isRsCommercialProjectBlocked(account) {
  return !rsCommercialReleaseOpen && account?.dealer_group === 'RICHER_SOUNDS';
}
