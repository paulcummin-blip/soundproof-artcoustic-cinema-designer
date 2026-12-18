import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Textarea } from '@/components/ui/textarea';

// useLayoutEffect warns when rendered on the server (tests render the dialog to static markup).
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * A textarea that grows with its content, so ordinary text is read in full without an
 * inner scrollbar. `rows` sets the starting (and minimum) height. Line breaks are the
 * textarea's own and are never altered; the value is passed straight through.
 */
const AutoGrowTextarea = React.forwardRef(function AutoGrowTextarea({ value, className = '', rows = 6, ...props }, forwardedRef) {
  const ref = useRef(null);
  const setRef = (node) => {
    ref.current = node;
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };

  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    if (!el.scrollHeight) return; // not laid out (hidden): leave the natural height
    el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
  };

  useIsoLayoutEffect(fit, [value]);
  useEffect(() => {
    window.addEventListener('resize', fit); // a narrower dialog wraps the text onto more lines
    return () => window.removeEventListener('resize', fit);
  }, []);

  return (
    <Textarea
      ref={setRef}
      value={value}
      rows={rows}
      className={`resize-none overflow-hidden ${className}`}
      {...props}
    />
  );
});

export default AutoGrowTextarea;