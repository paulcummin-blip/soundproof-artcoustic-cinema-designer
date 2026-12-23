import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { portalLaunchRejectionMessage } from '@/components/account/portalLaunchFailureCopy';
import { buildPlatformAdminAccessContext } from '@/lib/platformAdminAccessContext';
import { appParams, clearAppParamAuthFallback } from '@/lib/app-params';
import { createAxiosClient } from '@base44/sdk/dist/utils/axios-client';

import { retryAuthRequest, isUnexpectedAuthFailure, authFailureStatus, authCorrelationId, runAccountAccessCheck, resetAccountAccessRequests, hasRateLimit, isTransientAuthFailure, retryAfterMs, setSessionCheckPending } from '@/lib/authRecovery';
import { reportClientFailure, setExperienceContext } from '@/components/systemHealth/clientExperienceMonitor';
import { denialMessage, isVerificationUnavailable, supportReference } from '@/lib/accessDenialCopy';
import {
  beginAccessJourney, journeyRequestFields, journeyStage, journeyActivationConsumed,
  journeyServerHandled, journeyFailed, noteLoginRedirect,
} from '@/lib/accessJourney';

const AuthContext = createContext();

function takePortalLaunchPass() {
  const search = new URLSearchParams(window.location.search);
  const launchPass = search.get('launch_pass');
  if (!launchPass) return null;

  search.delete('launch_pass');
  const cleanUrl = `${window.location.pathname}${search.toString() ? `?${search}` : ''}${window.location.hash}`;
  window.history.replaceState({}, document.title, cleanUrl);
  return launchPass;
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [appPublicSettings, setAppPublicSettings] = useState(null); // Contains only { id, public_settings }

  const authFlight = useRef(null);
  const accessRefreshFlight = useRef(null);
  const lastAccessRefresh = useRef(0);
  const recoveryTimer = useRef(null);
  const [showRecovery, setShowRecovery] = useState(false);
  const identity = JSON.stringify([user?.id, user?.account_id, user?.role]);
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const cancelRecovery = () => { clearTimeout(recoveryTimer.current); recoveryTimer.current = null; };
  useEffect(() => {
    currentIdentity.current = identity;
    return () => { cancelRecovery(); currentIdentity.current = null; };
  }, [identity]);
  const [accessRefreshState, setAccessRefreshState] = useState(null);
  useEffect(() => {
    setShowRecovery(false);
    if (accessRefreshState !== 'waiting') return;
    const handle = setTimeout(() => setShowRecovery(true), 1200);
    return () => clearTimeout(handle);
  }, [accessRefreshState]);
  const checkStage = useRef('public_settings');
  const correlationId = useRef(null);
  const reportAuthFailure = (error) => {
    if (hasRateLimit(error) || !isUnexpectedAuthFailure(error) || error?.response?.data?.incident_reference || error?.data?.incident_reference) return;
    reportClientFailure({
      code: 'AUTHENTICATION_CONTEXT_FAILED',
      operation: checkStage.current,
      correlationId: correlationId.current,
      detail: 'Authentication verification failed; HTTP status: ' + authFailureStatus(error)
        + '; transport code: ' + String(error?.code || 'unknown').replace(/[^A-Z0-9_]/g,'').slice(0,40),
    });
  };

  useEffect(() => {
    checkAppState();
  }, []);

  const checkAppState = () => {
    if (authFlight.current) return authFlight.current;
    authFlight.current = runAppState().finally(() => { authFlight.current = null; });
    return authFlight.current;
  };
  const runAppState = async () => {
    correlationId.current = authCorrelationId();
    // The attempt reference is the correlation id: one reference for every stage of this start.
    beginAccessJourney({ attemptRef: correlationId.current, hasToken: Boolean(appParams.token) });
    checkStage.current = 'public_settings';
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);
      
      // First, check app public settings (with token if available)
      // This will tell us if auth is required, user not registered, etc.
      const appClient = createAxiosClient({
        baseURL: `${appParams.serverUrl}/api/apps/public`,
        headers: {
          'X-App-Id': appParams.appId
        },
        token: appParams.token, // Include token if available
        interceptResponses: true
      });
      
      try {
        const publicSettings = await retryAuthRequest(() => appClient.get(`/prod/public-settings/by-id/${appParams.appId}`));
        setAppPublicSettings(publicSettings);
        
        // If we got the app public settings successfully, check if user is authenticated
        if (appParams.token) {
          await checkUserAuth();
        } else {
          setIsLoadingAuth(false);
          setIsAuthenticated(false);
        }
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        reportAuthFailure(appError);
        if (isUnexpectedAuthFailure(appError)) {
          journeyFailed({ classification: 'AUTH_PROVIDER_FAILURE', stage: 'public_settings', reason: 'REQUEST_FAILED', httpStatus: authFailureStatus(appError) });
        } else {
          journeyServerHandled();
        }
        
        // Handle app-level errors
        if (appError.status === 403 && appError.data?.extra_data?.reason) {
          const reason = appError.data.extra_data.reason;
          if (reason === 'auth_required') {
            setAuthError({
              type: 'auth_required',
              message: 'Authentication required'
            });
          } else if (reason === 'user_not_registered') {
            setAuthError({
              type: 'user_not_registered',
              message: 'User not registered for this app'
            });
          } else {
            setAuthError({
              type: reason,
              message: appError.message
            });
          }
        } else {
          setAuthError({
            type: 'unknown',
            retryable: isUnexpectedAuthFailure(appError),
            correlationId: correlationId.current,
            message: 'Sound Proof could not complete the connection check. Please retry.'
          });
        }
        setIsLoadingPublicSettings(false);
        setIsLoadingAuth(false);
      }
    } catch (error) {
      reportAuthFailure(error);
      setAuthError({
        type: 'unknown',
        retryable: isUnexpectedAuthFailure(error),
        correlationId: correlationId.current,
        message: 'Sound Proof could not complete the connection check. Please retry.'
      });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  };

  const checkUserAuth = async () => {
    try {
      setIsLoadingAuth(true);
      checkStage.current = 'authenticated_session';
      const currentUser = await retryAuthRequest(() => base44.auth.me());
      setExperienceContext({userId: currentUser.id, accountId: currentUser.account_id || null});
      journeyStage('session_established');

      // A platform administrator opens Sound Proof directly. Admin authority is
      // the authenticated Base44 session role alone (the same authority the
      // server resolver applies), so it never waits on — and can never be
      // rejected by — the dealer path below: Sound Proof account linkage,
      // AccountMembership / dealer_account_id, or a Partner Portal launch. A
      // launch pass in the URL belongs to the dealer flow and is discarded
      // unread for an admin session.
      if (currentUser?.role === 'admin') {
        takePortalLaunchPass();
        journeyStage('access_context_resolved');
        setUser({
          ...currentUser,
          access_context: buildPlatformAdminAccessContext(currentUser),
        });
        setSessionCheckPending(false);
        setIsAuthenticated(true);
        setAuthError(null);
        setIsLoadingAuth(false);
        return;
      }

      // A launch pass is consumed only after Base44 has established the SSO
      // session. It is removed from browser history immediately and never used
      // as account authority; the server verifies the provider subject, live
      // portal session and pre-assigned Sound Proof membership.
      checkStage.current = 'portal_launch';
      const launchPass = takePortalLaunchPass();
      if (launchPass) {
        try {
          await base44.functions.invoke('consumePortalLaunch', {
            launch_pass: launchPass,
            target: 'SOUND_PROOF',
          });
          journeyActivationConsumed();
        } catch (launchError) {
          const payload = launchError?.response?.data || launchError?.data || {};
          const reason = payload?.reason || 'PORTAL_LAUNCH_REJECTED';
          // A stated refusal needs an administrator; a transport or server failure is a system fault.
          journeyFailed({
            classification: 'PORTAL_ACTIVATION_FAILURE', stage: 'portal_launch', httpStatus: authFailureStatus(launchError),
            reason: payload?.reason || (isUnexpectedAuthFailure(launchError) ? 'PORTAL_LAUNCH_UNAVAILABLE' : 'PORTAL_LAUNCH_REJECTED'),
          });
          setUser(currentUser);
          setIsAuthenticated(false);
          setAuthError({
            type: 'access_denied',
            reason,
            identity: currentUser?.email || null,
            message: reason === 'PORTAL_ACCOUNT_ASSIGNMENT_REQUIRED'
              ? 'The verified iCubed login is ready, but its Sound Proof administrator seat still needs to be assigned.'
              : portalLaunchRejectionMessage(reason),
          });
          setIsLoadingAuth(false);
          return;
        }
      }

      // Permissions are resolved server-side from the authoritative User,
      // Account and AccountMembership records. Browser-supplied roles are
      // never treated as authority.
      let accessContext = null;
      try {
        checkStage.current = 'getAccountAccessContext';
        const response = await retryAuthRequest(() => runAccountAccessCheck(() => base44.functions.invoke('getAccountAccessContext', {
          correlation_id: correlationId.current,
          ...journeyRequestFields(),
        })));
        accessContext = response?.data || null;
      } catch (accessError) {
        reportAuthFailure(accessError);
        const payload = accessError?.response?.data || accessError?.data || {};
        const reason = payload?.reason || payload?.error || 'ACCESS_CONTEXT_FAILED';
        // The server records every response it produced; only an unreachable server is reported from here.
        if (payload?.reason || payload?.correlation_id) journeyServerHandled();
        else journeyFailed({ classification: 'ACCOUNT_RESOLUTION_FAILURE', stage: 'access_check', reason: 'ACCESS_CHECK_UNREACHABLE', httpStatus: authFailureStatus(accessError) });
        setUser(currentUser);
        setIsAuthenticated(false);
        setAuthError({
          type: reason === 'ACCOUNT_SUSPENDED' ? 'account_suspended'
            : reason === 'ACCOUNT_NOT_ACTIVATED' ? 'account_not_activated'
            : reason === 'ACCOUNT_EXPIRED' ? 'account_expired'
            : 'access_denied',
          reason,
          identity: currentUser?.email || null,
          retryable: isUnexpectedAuthFailure(accessError),
          correlationId: supportReference(payload, correlationId.current),
          message: isVerificationUnavailable(reason)
            ? denialMessage(reason)
            : isUnexpectedAuthFailure(accessError)
              ? 'Sound Proof could not complete your account check. Your login is retained; please retry.'
              : denialMessage(reason, payload?.message)
        });
        setIsLoadingAuth(false);
        return;
      }

      if (!accessContext?.allowed) {
        const reason = accessContext?.reason || 'ACCOUNT_ACCESS_DENIED';
        journeyServerHandled();
        setUser(currentUser);
        setIsAuthenticated(false);
        setAuthError({
          type: reason === 'ACCOUNT_SUSPENDED' ? 'account_suspended'
            : reason === 'ACCOUNT_NOT_ACTIVATED' ? 'account_not_activated'
            : reason === 'ACCOUNT_EXPIRED' ? 'account_expired'
            : 'access_denied',
          reason,
          identity: currentUser?.email || null,
          correlationId: supportReference(accessContext, correlationId.current),
          message: denialMessage(reason, accessContext?.message)
        });
        setIsLoadingAuth(false);
        return;
      }

      journeyStage('access_context_resolved');
      const effectiveUser = {
        ...currentUser,
        ...(accessContext.user || {}),
        access_context: accessContext,
      };

      // Record access for the authenticated dealer. This no longer auto-activates
      // inactive accounts; it only records last_access_at for active, non-expired
      // accounts and returns the account's access state.
      if (effectiveUser.role !== 'admin') {
        const activityStarted = Date.now();
        try {
          checkStage.current = 'recordAccountAccess';
          // recordAccountAccess is a non-blocking account-activity recording, not
          // an authentication or access-authorisation check — that check
          // (getAccountAccessContext) already succeeded above. It is safe to
          // retry because the backend function has a 30-minute quiet window
          // that prevents duplicate USER_LOGIN_RECORDED audit entries, and
          // last_access_at is a harmless timestamp update.
          const res = await retryAuthRequest(() => base44.functions.invoke('recordAccountAccess', {correlation_id: correlationId.current}));
          const accessStatus = res?.data?.status;
          if (accessStatus === 'suspended') {
            journeyFailed({ classification: 'ACCESS_RESTRICTED', stage: 'access_check', reason: 'ACCOUNT_SUSPENDED' });
            setUser(effectiveUser);
            setAuthError({
              type: 'account_suspended',
              message: 'Sound Proof access suspended'
            });
            setIsAuthenticated(false);
            setIsLoadingAuth(false);
            return;
          }
          if (accessStatus === 'not_activated') {
            journeyFailed({ classification: 'ACCESS_RESTRICTED', stage: 'access_check', reason: 'ACCOUNT_NOT_ACTIVATED' });
            setUser(effectiveUser);
            setAuthError({
              type: 'account_not_activated',
              message: 'Sound Proof access has not been enabled'
            });
            setIsAuthenticated(false);
            setIsLoadingAuth(false);
            return;
          }
          if (accessStatus === 'expired') {
            journeyFailed({ classification: 'ACCESS_RESTRICTED', stage: 'access_check', reason: 'ACCOUNT_EXPIRED' });
            setUser(effectiveUser);
            setAuthError({
              type: 'account_expired',
              message: 'Sound Proof access has expired'
            });
            setIsAuthenticated(false);
            setIsLoadingAuth(false);
            return;
          }
        } catch (err) {
          // recordAccountAccess is a non-blocking activity recording, not an
          // authentication check. The auth check (getAccountAccessContext)
          // already succeeded above, so the session is valid regardless of
          // this failure. Report it as a data request failure (not
          // AUTHENTICATION_CONTEXT_FAILED) so the incident is classified
          // correctly and does not receive critical severity. A 429 from
          // this operation groups as AUTH_RATE_LIMIT_429 via the mechanism
          // classifier, separating it from general data rate limits.
          if (isUnexpectedAuthFailure(err)) {
            reportClientFailure({
              code: 'DATA_REQUEST_FAILED',
              operation: (err?.code === 'ERR_NETWORK' || err?.message === 'Network Error') && !authFailureStatus(err) && Date.now() - activityStarted < 3000 && window.location.pathname === '/Projects'
                ? 'activity:recordAccountAccess' : 'recordAccountAccess',
              correlationId: correlationId.current,
              http_status: authFailureStatus(err) || undefined,
              detail: 'Account activity recording failed; HTTP status: ' + authFailureStatus(err)
                + '; transport code: ' + String(err?.code || 'unknown').replace(/[^A-Z0-9_]/g,'').slice(0,40),
            });
          }
        }
      }

      setUser(effectiveUser);
      setSessionCheckPending(false);
      setIsAuthenticated(true);
      setAuthError(null);
      setIsLoadingAuth(false);
    } catch (error) {
      reportAuthFailure(error);
      setIsLoadingAuth(false);
      setIsAuthenticated(false);

      // A rejected session is an expected outcome the user resolves by signing in again; anything else is a
      // failure of the authenticated-session check itself.
      if (error.status === 401 || error.status === 403) journeyServerHandled();
      else journeyFailed({ classification: 'AUTH_PROVIDER_FAILURE', stage: 'authenticated_session', reason: 'SESSION_CHECK_FAILED', httpStatus: authFailureStatus(error) });

      if (error.status === 401 || error.status === 403) {
        setAuthError({
          type: 'auth_required',
          message: 'Authentication required'
        });
      } else {
        setAuthError({
          type: 'unknown',
          retryable: isUnexpectedAuthFailure(error),
          correlationId: correlationId.current,
          message: 'Sound Proof could not verify the connection for this login. Your session is retained; please retry.'
        });
      }
    }
  };

  const refreshSessionAccess = ({ force = false, recovery = false } = {}) => {
    if (!isAuthenticated || !user || user.role === 'admin') return Promise.resolve();
    if (accessRefreshFlight.current) return accessRefreshFlight.current;
    if (!force && Date.now() - lastAccessRefresh.current < 15000) return Promise.resolve();
    cancelRecovery();
    lastAccessRefresh.current = Date.now();
    // Keep a verified session interactive during routine revalidation.
    // If verification previously failed, keep the block until a check succeeds.
    accessRefreshFlight.current = (async () => {
      try {
        const response = await runAccountAccessCheck(() => base44.functions.invoke('getAccountAccessContext', {
          correlation_id: authCorrelationId(),
        }));
        if (identity !== currentIdentity.current) return;
        const context = response?.data;
        if (!context || typeof context.allowed !== 'boolean') throw new Error('Incomplete account verification response');
        if (!context.allowed) {
          setSessionCheckPending(true);
          const reason = context.reason || 'ACCOUNT_ACCESS_DENIED';
          setAuthError({
            type: reason === 'ACCOUNT_EXPIRED' ? 'account_expired'
              : reason === 'ACCOUNT_SUSPENDED' ? 'account_suspended'
              : reason === 'ACCOUNT_NOT_ACTIVATED' ? 'account_not_activated' : 'access_denied',
            reason, identity: user.email, message: context.message || 'Account access is not available.',
          });
          setIsAuthenticated(false);
        } else {
          if ((context.user?.id && context.user.id !== user.id) ||
              (context.user?.account_id && context.user.account_id !== user.account_id)) {
            setSessionCheckPending(true);
            setAuthError({type:'auth_required', message:'Please sign in again.'});
            setIsAuthenticated(false);
            setAccessRefreshState(null);
            return;
          }
          setSessionCheckPending(false);
          setUser(previous => ({ ...previous, ...(context.user || {}), access_context: context }));
          setAuthError(null);
        }
        setAccessRefreshState(null);
      } catch (error) {
        if (identity !== currentIdentity.current) return;
        setSessionCheckPending(true);
        const payload = error?.response?.data || error?.data || {};
        const reason = payload.reason;
        if (['ACCOUNT_EXPIRED', 'ACCOUNT_SUSPENDED', 'ACCOUNT_NOT_ACTIVATED'].includes(reason)) {
          setAuthError({ type: reason === 'ACCOUNT_EXPIRED' ? 'account_expired'
            : reason === 'ACCOUNT_SUSPENDED' ? 'account_suspended' : 'account_not_activated',
            reason, identity: user.email });
          setIsAuthenticated(false);
          setAccessRefreshState(null);
        } else if ([401, 403].includes(authFailureStatus(error))) {
          setAuthError({ type: 'auth_required', message: 'Please sign in again.' });
          setIsAuthenticated(false);
          setAccessRefreshState(null);
        } else {
          // Keep the mounted editor and draft. A transient connection error
          // must not unmount the user's work or imply access was verified.
          const hint = retryAfterMs(error);
          const recover = !recovery && isTransientAuthFailure(error) &&
            (!hasRateLimit(error) || hint != null) && (hint ?? 0) <= 25000;
          setAccessRefreshState(recover ? 'waiting' : 'failed');
          if (recover) {
            recoveryTimer.current = setTimeout(() => {
              if (identity === currentIdentity.current) void refreshSessionAccess({ force: true, recovery: true });
            }, Math.max(1400, hint ?? 0));
          }
          reportAuthFailure(error);
        }
      }
    })().finally(() => { accessRefreshFlight.current = null; });
    return accessRefreshFlight.current;
  };

  useEffect(() => {
    if (!isAuthenticated || !user || user.role === 'admin') return;
    const resume = () => {
      if (document.visibilityState === 'visible') refreshSessionAccess();
    };
    const reconnect = () => refreshSessionAccess({ force: true });
    window.addEventListener('focus', resume);
    window.addEventListener('online', reconnect);
    document.addEventListener('visibilitychange', resume);
    const timer = window.setInterval(resume, 60000);
    return () => {
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', reconnect);
      document.removeEventListener('visibilitychange', resume);
      window.clearInterval(timer);
    };
  }, [isAuthenticated, user?.id, user?.role, user?.account_id]);

  const logout = (shouldRedirect = true, redirectUrl = window.location.href) => {
    cancelRecovery();
    currentIdentity.current = null;
    resetAccountAccessRequests();
    setSessionCheckPending(true);
    setAccessRefreshState(null);
    clearAppParamAuthFallback();

    if (shouldRedirect) {
      // The page is leaving. Clearing React auth state here would render the
      // login redirect and supersede the server-side logout navigation, leaving
      // the session cookie in place, so state is left to the page reload.
      base44.auth.logout(redirectUrl);
    } else {
      setUser(null);
      setIsAuthenticated(false);
      // Just remove the token without redirect
      base44.auth.logout();
    }
  };

  const navigateToLogin = () => {
    // Counted so a later entry can show how many hosted sign-in attempts preceded it.
    noteLoginRedirect();
    // Use the SDK's redirectToLogin method
    base44.auth.redirectToLogin(window.location.href);
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      logout,
      navigateToLogin,
      checkAppState
    }}>
      <div inert={accessRefreshState ? '' : undefined}>{children}</div>
      {accessRefreshState && (
        <dialog role="dialog" aria-modal="true" aria-label="Reconnecting"
          ref={node => { if (node && !node.open) node.showModal(); }}
          onCancel={event => event.preventDefault()}
          className={accessRefreshState === 'waiting' && !showRecovery
            ? 'opacity-0 pointer-events-none backdrop:bg-transparent'
            : 'm-auto rounded-xl border-0 bg-white px-6 py-4 text-sm text-[#20342b] shadow-md backdrop:bg-black/5'}>
          <span role="status">{accessRefreshState === 'waiting' ? 'Reconnecting…' : 'We couldn’t reconnect.'}</span>
          <button hidden={accessRefreshState === 'waiting'} onClick={() => refreshSessionAccess({ force: true })}
            className="ml-3 rounded-lg bg-[#20342b] px-4 py-2 text-white">Try again</button>
        </dialog>
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};