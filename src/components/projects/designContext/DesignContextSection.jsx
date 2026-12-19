import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import DesignContextItemRow from './DesignContextItemRow';
import DesignContextVersionPicker, { versionLabel } from './DesignContextVersionPicker';
import DesignNoteField from './DesignNoteField';
import useVersionDesignContext from './useVersionDesignContext';
import {
  draftChanges, markRemoved, revertItem, setAnswer, setNote, setNoReason, summariseDraft,
} from './designContextEditModel';

const byNumber = (a, b) => (a.version_number ?? 0) - (b.version_number ?? 0);

/**
 * Design Context of Edit Project. Collapsed by default, directly below Installer's
 * Comments. It is the version-specific source of the designer's explanations and notes:
 * kept apart from the Client Brief, the project-wide Installer's Comments, the Original
 * Correspondence and Private Team Notes, and never merged with or reconciled against them.
 *
 * Nothing is read until the section is opened, no question is asked and no AI is called.
 * Changes are staged and written only by "Save Design Context", for the selected version
 * alone. `onDirty` lets the dialog hold back its own save while changes are unsaved.
 */
export default function DesignContextSection({ projectId, versions, activeVersionId, onDirty }) {
  const options = useMemo(() => {
    const list = (versions || []).filter((v) => v?.id).slice().sort(byNumber);
    return list.length ? list : (activeVersionId ? [{ id: activeVersionId }] : []);
  }, [versions, activeVersionId]);
  const [versionId, setVersionId] = useState(activeVersionId || options[0]?.id || null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const ctx = useVersionDesignContext({ projectId, versionId, enabled: open });

  useEffect(() => { setDraft(ctx.status === 'loaded' ? ctx.baseline : null); }, [ctx.status, ctx.baseline]);
  useEffect(() => { setMessage(null); }, [versionId]);
  const changes = draft ? draftChanges(ctx.baseline, draft) : null;
  useEffect(() => { onDirty?.(Boolean(changes?.dirty)); }, [changes?.dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const selected = options.find((v) => v.id === versionId);
  const busy = saving || ctx.status === 'loading';
  const update = (fn) => (...args) => setDraft((d) => fn(d, ...args));
  const save = async () => {
    setSaving(true);
    setMessage(null);
    const result = await ctx.save({ incoming: changes.incoming, removedIds: changes.removedIds, note: draft.note });
    setSaving(false);
    if (!result.ok) setMessage({ error: true, text: result.message });
    else setMessage({ error: false, text: 'Design Context saved for this version.' });
  };

  return (
    <details className="group rounded-lg border border-[#deddd6] bg-[#faf9f6] p-3" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-[#3E4349] [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
        <span>Design Context</span>
        <span className="text-xs font-normal text-[#545953]">· version specific</span>
        {ctx.status === 'loaded' && <span className="rounded-full bg-[#EDF3EF] px-2 py-0.5 text-xs font-normal text-[#213428]">{summariseDraft(ctx.baseline)}</span>}
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-[#545953]">
          The reasons behind design decisions in one design version. Separate from the Client Brief and the project-wide Installer's Comments, and used when Technical Reports and Client Proposals are created for this version.
        </p>
        <DesignContextVersionPicker versions={options} value={versionId} activeVersionId={activeVersionId} disabled={busy || changes?.dirty} onChange={setVersionId} />
        {selected && <p className="text-sm font-medium text-[#213428]">Showing {versionLabel(selected, activeVersionId)}. Changes here apply to this version only.</p>}
        {!versionId && <p className="text-sm text-[#545953]">This project has no design version yet.</p>}
        {ctx.status === 'loading' && <p className="text-sm text-[#545953]">Loading this version's Design Context…</p>}
        {ctx.status === 'failed' && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <span>This version's Design Context could not be loaded.</span>
            <Button type="button" variant="outline" size="sm" onClick={ctx.reload}>Retry</Button>
          </div>
        )}
        {draft && (
          <>
            {draft.items.length === 0 && <p className="text-sm text-[#545953]">No questions or answers are saved for this version.</p>}
            <ul className="space-y-2">
              {draft.items.map((item) => (
                <DesignContextItemRow
                  key={item.question_id}
                  item={item}
                  changed={changes.incoming.some((c) => c.question_id === item.question_id)}
                  disabled={busy}
                  onAnswer={(text) => setDraft((d) => setAnswer(d, item.question_id, text))}
                  onNoReason={() => setDraft((d) => setNoReason(d, item.question_id))}
                  onRemove={() => setDraft((d) => markRemoved(d, item.question_id))}
                  onRestore={() => setDraft((d) => markRemoved(d, item.question_id, false))}
                  onRevert={() => setDraft((d) => revertItem(d, ctx.baseline, item.question_id))}
                />
              ))}
            </ul>
            <DesignNoteField value={draft.note} disabled={busy} onChange={update(setNote)} />
            {changes.invalidIds.length > 0 && <p className="text-sm text-[#8b4025]">An answer cannot be empty. Enter its wording, confirm no particular reason, or remove it.</p>}
            {changes.removedIds.length > 0 && <p className="text-sm text-[#8b4025]">{changes.removedIds.length === 1 ? '1 answer' : `${changes.removedIds.length} answers`} will be deleted from this version and no longer used in new documents.</p>}
            {message && <p role={message.error ? 'alert' : 'status'} className={`text-sm ${message.error ? 'text-red-700' : 'text-[#213428]'}`}>{message.text}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={busy || !changes.dirty} onClick={() => setDraft(ctx.baseline)}>Discard changes</Button>
              <Button type="button" size="sm" disabled={busy || !changes.savable} onClick={save} style={{ backgroundColor: '#1B1A1A', color: '#FFFFFF' }}>
                {saving ? 'Saving…' : 'Save Design Context'}
              </Button>
            </div>
          </>
        )}
      </div>
    </details>
  );
}