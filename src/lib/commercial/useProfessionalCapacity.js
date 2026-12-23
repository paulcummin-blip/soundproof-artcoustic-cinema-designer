// React hook for reading canonical Professional Project capacity.
//
// Source of truth: CapacityLedger SUM(delta) for the account — resolved
// server-side via the getProfessionalProjectCapacity backend function.
// The browser never supplies account_id; the backend resolves it from
// the authenticated user record (same pattern as getEffectivePromotion).
//
// Returns:
//   status: "OK" | "ADMIN" | "ACCOUNT_NOT_LINKED" | "ERROR" | "LOADING"
//   available: number | null  (null for non-OK / loading / admin)
//
// Admin users receive status "ADMIN" — the UI hides the dealer commercial
// header for them. Dealers with no linked account receive
// "ACCOUNT_NOT_LINKED" — the UI also hides the commercial header.

import { useState } from 'react';
import { useCommercialPoll } from './useCommercialPoll.js';

const config = {
  empty: { status: 'ERROR', available: null },
  valid: data => ['ADMIN', 'ACCOUNT_NOT_LINKED'].includes(data?.status) ||
    (data?.status === 'OK' && Number.isFinite(data.available)),
  map: data => ({ status: data.status, available: data.available ?? null })
};

/**
 * @returns {{ status: string, available: number|null, loading: boolean, refresh: Function }}
 */
export function useProfessionalCapacity(projects = false) {
  const [state, setState] = useState({ status: 'LOADING', available: null });
  const [loading, setLoading] = useState(true);

  const refresh = useCommercialPoll('getProfessionalProjectCapacity', projects, setState, setLoading, config);

  return { ...state, loading, refresh };
}