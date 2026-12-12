// reviewCaptureClient.js
// ---------------------------------------------------------------------------
// Sends one completed assessment (or one electronic result) to the existing
// engineeringReview backend function. It NEVER throws: an archive failure must
// not reach the designer's workflow, so every outcome is returned as data.
//
//   { done: true,  setKey, result }   the archive holds it (created or already there),
//                                     or the server refused it for good (4xx): do not retry
//   { done: false }                   a transient failure: a later attempt may succeed
// ---------------------------------------------------------------------------

// A refusal that retrying cannot change: invalid evidence, no access to this
// project (a shared recipient), or a project/version/set that no longer exists.
const FINAL_REFUSALS = new Set([400, 403, 404, 409]);

async function defaultInvoke(body) {
  const { base44 } = await import("@/api/base44Client");
  return base44.functions.invoke("engineeringReview", body);
}

const statusOf = (error) => error?.response?.status ?? error?.status ?? null;

async function send(body, invoke) {
  try {
    const response = await invoke(body);
    const data = response?.data ?? response;
    if (data && data.ok === true) return { done: true, ok: true, setKey: data.set_key || null, result: data.result || null };
    return { done: false };
  } catch (error) {
    return FINAL_REFUSALS.has(statusOf(error)) ? { done: true, ok: false, setKey: null, result: null } : { done: false };
  }
}

/** Append one completed recommendation set (the server deduplicates by set key). */
export const sendReviewCapture = (payload, invoke = defaultInvoke) => send({ action: "capture", payload }, invoke);

/** Attach one completed electronic optimisation result to an archived set. */
export const sendElectronicResult = (setKey, result, invoke = defaultInvoke) =>
  send({ action: "attach_electronic", set_key: setKey, result }, invoke);