// Resolves the authenticated dealer's own Partner Portal / Lovable Dealer
// Page URL. Read-only — calls resolveDealerAccountNavigation, which derives
// the account from the authenticated session and fails closed on any
// ambiguity. The browser never supplies an account or dealer selector.
//
// Returns { url: string|null, loading: boolean }.
// url is null for admin users, non-dealer accounts, or unresolved identities.

import { useState, useEffect } from 'react';
import { requestDealerNavigationUrl } from '@/components/projects/dealerNavigationRequest';
import { useAuth } from '@/lib/AuthContext';
import { hasCapability } from '@/lib/accountAccess';

export function useDealerAccountNavigation() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canUseCommercial = hasCapability(user, 'commercial');
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user || isAdmin || !canUseCommercial) {
      setUrl(null);
      setLoading(false);
      return;
    }

    // Bounded, cancellable lookup; fails closed (link hidden) on timeout or failure.
    const controller = new AbortController();
    requestDealerNavigationUrl({ signal: controller.signal }).then((result) => {
      if (result.status === 'cancelled' || controller.signal.aborted) return;
      setUrl(result.url);
      setLoading(false);
    });

    return () => controller.abort();
  }, [user?.id, isAdmin, canUseCommercial]);

  return { url, loading };
}