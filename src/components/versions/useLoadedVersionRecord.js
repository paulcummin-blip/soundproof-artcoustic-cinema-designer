// useLoadedVersionRecord.js
// Resolves the version record of the design that is loaded, for the case where
// the project's version list does not contain it (the list is still loading, or
// failed to load). It uses the shared single-flight project read, the same read
// the design loader makes, so it adds no polling and no repeated request.

import { useEffect, useState } from "react";
import { readProjectVersionRecord } from "@/components/state/projectReadCache";

export function useLoadedVersionRecord({ projectId, versionId, needed }) {
  const [state, setState] = useState({ versionId: null, record: null, settled: false });

  useEffect(() => {
    if (!needed || !projectId || !versionId) return undefined;
    let cancelled = false;
    readProjectVersionRecord(versionId)
      .then((record) => (record && String(record.project_id) === String(projectId) ? record : null), () => null)
      .then((record) => { if (!cancelled) setState({ versionId, record, settled: true }); });
    return () => { cancelled = true; };
  }, [needed, projectId, versionId]);

  const current = state.versionId === versionId;
  return {
    record: current ? state.record : null,
    pending: !!needed && !!versionId && !(current && state.settled),
  };
}