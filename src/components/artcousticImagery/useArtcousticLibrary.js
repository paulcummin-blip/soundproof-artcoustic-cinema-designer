/**
 * useArtcousticLibrary
 * --------------------
 * The master Artcoustic Image Library, read live from the database so any change
 * the administrator makes is available to designers immediately, with no
 * application publication. Designers never see archived images; the
 * administrator can ask for them.
 */

import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

export function useArtcousticLibrary({ includeArchived = false } = {}) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    try {
      const result = await base44.entities.ArtcousticImage.list('-created_date', 500);
      const list = Array.isArray(result) ? result : (result?.items || []);
      setImages(includeArchived ? list : list.filter((image) => image.archived !== true));
      setError(null);
    } catch (e) {
      setError('The Artcoustic Library could not be loaded. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [includeArchived]);

  useEffect(() => { reload(); }, [reload]);

  return { images, loading, error, reload };
}

export default useArtcousticLibrary;