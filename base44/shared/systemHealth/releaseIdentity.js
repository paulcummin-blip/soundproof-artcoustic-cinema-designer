export function safeReleaseIdentity(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(value) ? value : null;
}

/** A source revision is only ever a full 40-character git object id. Anything else is unknown. */
export function safeSourceRevision(value) {
  return typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) ? value : null;
}

export function backendReleaseIdentity() {
  try {
    return safeReleaseIdentity(Deno.env.get('DENO_DEPLOYMENT_ID')) ||
      safeReleaseIdentity(Deno.env.get('SOUND_PROOF_BACKEND_RELEASE_ID'));
  } catch {
    return null;
  }
}