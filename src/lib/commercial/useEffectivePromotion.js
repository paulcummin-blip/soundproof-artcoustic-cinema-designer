// React hook for reading the dealer-facing effective promotion.
//
// Calls the getEffectivePromotion backend function (read-only).
// The backend resolves account_id from the authenticated user — the
// client never supplies account_id, dealer_group, or promotion_id.
//
// Returns only dealer-facing display fields:
//   { isEffective, promotionType, headline, message, endsAt, loading }
//
// Commercial enforcement remains backend-authoritative. This hook is
// display-only — it does not decide project-creation eligibility.

import { useState, useEffect } from 'react';
import { useCommercialPoll } from './useCommercialPoll.js';

const config = {
  empty: { isEffective: false, promotionType: null, headline: null, message: null, endsAt: null },
  valid: data => typeof data?.is_effective === 'boolean',
  map: data => ({
    isEffective: data.is_effective && (!data.ends_at || Date.parse(data.ends_at) > Date.now()),
    promotionType: data.promotion_type || null, headline: data.headline || null,
    message: data.message || null, endsAt: data.ends_at || null
  })
};

/**
 * @returns {{
 *   isEffective: boolean,
 *   promotionType: string|null,
 *   headline: string|null,
 *   message: string|null,
 *   endsAt: string|null,
 *   loading: boolean,
 *   refresh: Function
 * }}
 */
export function useEffectivePromotion(projects = false) {
  const [state, setState] = useState({
    isEffective: false,
    promotionType: null,
    headline: null,
    message: null,
    endsAt: null,
  });
  const [loading, setLoading] = useState(true);

  const refresh = useCommercialPoll('getEffectivePromotion', projects, setState, setLoading, config);

  // Instant expiry timer — when an effective promotion is showing, schedule a
  // refresh at the exact ends_at boundary so the UI switches to the normal
  // "Buy Projects" state immediately without a manual page refresh.
  useEffect(() => {
    if (!state.isEffective || !state.endsAt) return;
    const endMs = new Date(state.endsAt).getTime();
    if (!Number.isFinite(endMs)) return;
    const delay = endMs - Date.now();
    // If already past the boundary, refresh immediately.
    const expire = () => { setState(config.empty); refresh(); };
    if (delay <= 0) {
      expire();
      return;
    }
    // Cap at ~24h to avoid huge setTimeout values; the poll will also catch it.
    const cappedDelay = Math.min(delay, 24 * 60 * 60 * 1000);
    const id = setTimeout(delay === cappedDelay ? expire : refresh, cappedDelay);
    return () => clearTimeout(id);
  }, [state.isEffective, state.endsAt, refresh]);

  return { ...state, loading, refresh };
}

/**
 * Format an ISO ends_at timestamp as a compact dealer-facing date.
 * e.g. "31 Dec 2026".
 * @param {string|null} iso
 * @returns {string}
 */
export function formatPromotionEndDate(iso) {
  if (!iso) return '';
  try {
    // ends_at is exclusive (e.g. 2027-01-01T00:00:00Z = "until 31 Dec 2026").
    // The last effective day is 1ms before ends_at.
    const endMs = new Date(iso).getTime();
    if (!Number.isFinite(endMs)) return '';
    const d = new Date(endMs - 1);
    if (isNaN(d.getTime())) return '';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                     'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  } catch (_e) {
    return '';
  }
}

/**
 * Format an ISO ends_at timestamp as a full dealer-facing date.
 * e.g. "28 February 2027". Used for the Unlimited Projects promotion line.
 * @param {string|null} iso
 * @returns {string}
 */
export function formatPromotionEndDateLong(iso) {
  if (!iso) return '';
  try {
    const endMs = new Date(iso).getTime();
    if (!Number.isFinite(endMs)) return '';
    const d = new Date(endMs - 1);
    if (isNaN(d.getTime())) return '';
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
                     'July', 'August', 'September', 'October', 'November', 'December'];
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  } catch (_e) {
    return '';
  }
}