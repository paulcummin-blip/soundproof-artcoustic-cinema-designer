import { createContext, useEffect, useRef, useState } from 'react';
import { artworkView, getBalancedArtwork } from './balancedArtwork.js';

// The proof keeps the original A and other historical candidates available.
export const OriginalArtworkProofContext = createContext(false);
// Present only inside affected ProductArtwork: legacy filter for loading.
export const BalancedArtworkContext = createContext(null);

export function useBalancedArtwork(key, enabled, width, height) {
  const ref = useRef(null);
  const [rendered, setRendered] = useState(null);
  useEffect(() => {
    if (!enabled || !ref.current) return;
    const image = ref.current;
    let active = true, timer, previous;
    let root = image.ownerSVGElement;
    while (root?.ownerSVGElement) root = root.ownerSVGElement;
    const prepare = () => {
      const view = artworkView(image, key);
      if (!(view?.mmPerPx > 0)) return;
      const scale = view.mmPerPx.toFixed(6);
      if (scale === previous) return;
      previous = scale;
      getBalancedArtwork(key, view).then(href => {
        if (active && previous === scale) setRendered({ key, href });
      }).catch(error => {
        if (active) console.warn('Balanced artwork unavailable:', key, error.message);
        previous = null;
      });
    };
    const resize = () => { clearTimeout(timer); timer = setTimeout(prepare, 100); };
    prepare();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    if (root) observer?.observe(root);
    return () => { active = false; clearTimeout(timer); observer?.disconnect(); };
  }, [key, enabled, width, height]);
  return { ref, href: enabled && rendered?.key === key ? rendered.href : null };
}
