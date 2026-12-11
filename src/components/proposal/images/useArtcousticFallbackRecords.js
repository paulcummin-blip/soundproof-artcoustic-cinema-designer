/**
 * useArtcousticFallbackRecords
 * ----------------------------
 * The approved Artcoustic images an administrator has uploaded, read once for
 * the proposal being composed. A read that fails reads as "none uploaded", so
 * the proposal composes exactly as it did before this imagery existed.
 */

import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

export function useArtcousticFallbackRecords() {
  const [records, setRecords] = useState([]);

  useEffect(() => {
    let cancelled = false;
    base44.entities.ArtcousticImage.list('created_date', 100)
      .then((result) => {
        if (!cancelled) setRecords(Array.isArray(result) ? result : (result?.items || []));
      })
      .catch(() => {
        if (!cancelled) setRecords([]);
      });
    return () => { cancelled = true; };
  }, []);

  return records;
}

export default useArtcousticFallbackRecords;