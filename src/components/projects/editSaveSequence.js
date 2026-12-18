// BRIEF-02C.1. The Edit Project save, as an ordered sequence of the EXISTING writes
// (Installer's Comments, project details, measurement preference). Each step is only
// run when it has something to save, and the result says exactly which steps are
// CONFIRMED, so a retry never repeats a confirmed write and the message never claims
// more or less than is known. It adds no persistence of its own.

/**
 * What a rejected write tells us about whether it landed:
 *  - 'stale'     the server refused because the stored text had changed (nothing written).
 *  - 'refused'   the server answered with a definite client error (nothing written).
 *  - 'uncertain' no answer, a timeout or a server fault: the write may or may not have landed.
 */
export function classifyWriteError(err) {
  const status = err?.response?.status;
  if (status === 409 && err?.response?.data?.code === 'STALE') return 'stale';
  if (Number.isInteger(status) && status >= 400 && status < 500 && status !== 408) return 'refused';
  return 'uncertain';
}

function failureMessage({ step, kind, confirmed, pending }) {
  const done = [];
  if (confirmed.comments) done.push("Installer's Comments");
  if (confirmed.project) done.push('project details');
  const saved = done.length ? `${done.join(' and ')} saved. `.replace(/^./, (c) => c.toUpperCase()) : '';
  const unitNote = step !== 'unit' && pending.unit ? ' The measurement unit change was not saved either.' : '';
  if (step === 'comments') {
    const others = pending.project || pending.unit ? ' Your other changes were not saved.' : '';
    if (kind === 'stale') {
      return `Installer's Comments were changed by someone else after you opened this project, so your version was not saved.${others} Your text is still in the form. Reopen the project to see the latest comments.`;
    }
    if (kind === 'uncertain') return `We could not confirm whether Installer's Comments were saved.${others} Please try again.`;
    return `Installer's Comments could not be saved.${others} Please try again.`;
  }
  if (step === 'project') {
    const what = confirmed.comments ? 'your other project changes' : 'your project changes';
    if (kind === 'uncertain') return `${saved}We could not confirm whether ${what} were saved.${unitNote} Please try again.`;
    return `${saved}${confirmed.comments ? 'Your other project changes' : 'Your project changes'} could not be saved.${unitNote} Please try again.`;
  }
  return `${saved}The measurement unit could not be saved to the project, so it applies on this device only. Select Save Changes to try again.`;
}

/**
 * @param {{comments?: null|(() => Promise<any>), project?: null|(() => Promise<any>), unit?: null|(() => Promise<{saved?: boolean}>)}} steps
 * @returns {Promise<{ok: boolean, confirmed: {comments: boolean, project: boolean, unit: boolean},
 *   updated: any, message: string|null, status: number|null}>}
 */
export async function runEditSave({ comments = null, project = null, unit = null } = {}) {
  const confirmed = { comments: false, project: false, unit: false };
  const pending = { project: Boolean(project), unit: Boolean(unit) };
  let updated = null;
  const stop = (step, kind, err) => ({
    ok: false,
    confirmed,
    updated,
    status: err?.response?.status ?? null,
    message: failureMessage({ step, kind, confirmed, pending }),
  });

  if (comments) {
    try { await comments(); confirmed.comments = true; } catch (err) { return stop('comments', classifyWriteError(err), err); }
  }
  if (project) {
    try { updated = (await project()) ?? null; confirmed.project = true; } catch (err) { return stop('project', classifyWriteError(err), err); }
  }
  if (unit) {
    let saved = false;
    try { saved = (await unit())?.saved === true; } catch { saved = false; }
    if (!saved) return stop('unit', 'unsaved', null);
    confirmed.unit = true;
  }
  return { ok: true, confirmed, updated, message: null, status: null };
}