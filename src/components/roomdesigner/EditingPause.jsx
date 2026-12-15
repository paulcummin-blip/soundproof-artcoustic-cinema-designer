import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { renewEditingControl } from '@/components/state/editingControlStore';

// A modal also suspends portalled controls, without replacing the designer,
// answer form, photograph crop or PDF proof behind it.
export default function EditingPause({ control }) {
  const dialog = useRef(null);
  const [visible, show] = useState(false);
  const retry = control.retriesExhausted && !control.saveOutcomeUnverified;
  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => show(true), 1200);
    return () => clearTimeout(timer);
  }, []);
  return <dialog ref={dialog} onCancel={e => e.preventDefault()} aria-label="Reconnecting"
    className="m-auto border-0 bg-transparent p-0 backdrop:bg-black/5">
    {(visible || retry) && <div role="status" className="rounded-xl bg-white px-6 py-4 text-sm text-[#20342b] shadow-md">
      {control.saveOutcomeUnverified ? 'Checking your last save…' : retry
        ? <>We couldn’t reconnect. <button className="ml-3 rounded-lg bg-[#20342b] px-4 py-2 text-white"
            onClick={() => renewEditingControl(control.projectId, control.session)}>Try again</button></>
        : 'Reconnecting…'}
    </div>}
  </dialog>;
}
