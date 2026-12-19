import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, clearCsrfToken, subscribeUnauthorized } from '../services/apiClient.js';
import {
  fetchAuthStatus,
  fetchOperatorSessions,
  loginWithPasscode,
  logoutOperator,
  revokeOperatorSession,
  revokeOtherOperatorSessions,
  setupOperatorPasscode,
} from '../services/authService.js';

const DEFAULT_STATUS = {
  securityEnabled: false,
  passcodeConfigured: false,
  authenticated: false,
  sessionId: null,
  deviceName: null,
  expiresAt: null,
  locked: false,
  retryAfterSeconds: 0,
};

export function useAuthSession() {
  const [ready, setReady] = useState(false);
  const [authStatus, setAuthStatus] = useState(DEFAULT_STATUS);
  const [authError, setAuthError] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [sessionsError, setSessionsError] = useState('');

  const refreshAuthStatus = useCallback(async () => {
    try {
      const next = await fetchAuthStatus();
      setAuthStatus({ ...DEFAULT_STATUS, ...(next || {}) });
      setAuthError('');
      return next;
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setAuthStatus(DEFAULT_STATUS);
        return DEFAULT_STATUS;
      }
      clearCsrfToken();
      return null;
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  useEffect(() => {
    return subscribeUnauthorized(() => {
      setAuthStatus((prev) => {
        if (!prev.securityEnabled && !prev.authenticated) {
          return prev;
        }
        return {
          ...prev,
          authenticated: false,
          sessionId: null,
          expiresAt: null,
        };
      });
      setSessions([]);
      setSessionNotice('Session expired or revoked. Enter your passcode to unlock.');
    });
  }, []);

  const login = useCallback(async (passcode) => {
    setBusy(true);
    setAuthError('');
    setSessionNotice('');
    try {
      const next = await loginWithPasscode(passcode);
      setAuthStatus({ ...DEFAULT_STATUS, ...(next || {}) });
      return { ok: true, status: next };
    } catch (err) {
      const retry = err instanceof ApiClientError ? err.retryAfterSeconds : 0;
      const locked = err instanceof ApiClientError && err.status === 429;
      if (locked) {
        setAuthStatus((prev) => ({
          ...prev,
          locked: true,
          retryAfterSeconds: retry || prev.retryAfterSeconds,
        }));
      }
      const message = err?.message || 'Unable to verify operator passcode.';
      setAuthError(message);
      return { ok: false, message, locked, retryAfterSeconds: retry };
    } finally {
      setBusy(false);
    }
  }, []);

  const setupAndUnlock = useCallback(async (newPasscode) => {
    setBusy(true);
    setAuthError('');
    setSessionNotice('');
    try {
      await setupOperatorPasscode({ newPasscode });
      const next = await loginWithPasscode(newPasscode);
      setAuthStatus({ ...DEFAULT_STATUS, ...(next || {}) });
      return { ok: true, status: next };
    } catch (err) {
      const message = err?.message || 'Unable to configure operator passcode.';
      setAuthError(message);
      return { ok: false, message };
    } finally {
      setBusy(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setBusy(true);
    setAuthError('');
    try {
      const next = await logoutOperator();
      setAuthStatus({ ...DEFAULT_STATUS, ...(next || {}), authenticated: false, sessionId: null });
      setSessions([]);
      setSessionNotice('Console locked.');
    } catch {
      clearCsrfToken();
      setAuthStatus((prev) => ({ ...prev, authenticated: false, sessionId: null, expiresAt: null }));
    } finally {
      setBusy(false);
    }
  }, []);

  const loadSessions = useCallback(async () => {
    if (!authStatus.securityEnabled || !authStatus.authenticated) {
      setSessions([]);
      return [];
    }
    setSessionsError('');
    try {
      const list = await fetchOperatorSessions();
      setSessions(list);
      return list;
    } catch (err) {
      setSessionsError(err?.message || 'Unable to load active sessions.');
      return [];
    }
  }, [authStatus.authenticated, authStatus.securityEnabled]);

  const revokeSession = useCallback(async (sessionId) => {
    if (!sessionId) {
      return { ok: false, message: 'Session ID is required.' };
    }
    setSessionsError('');
    try {
      const revoked = await revokeOperatorSession(sessionId);
      if (revoked?.current || sessionId === authStatus.sessionId) {
        clearCsrfToken();
        setAuthStatus((prev) => ({
          ...prev,
          authenticated: false,
          sessionId: null,
          expiresAt: null,
        }));
        setSessions([]);
        setSessionNotice('Current session was revoked. Unlock to continue.');
        return { ok: true, revokedCurrent: true };
      }
      await loadSessions();
      return { ok: true, revokedCurrent: false };
    } catch (err) {
      const message = err?.message || 'Unable to revoke session.';
      setSessionsError(message);
      return { ok: false, message };
    }
  }, [authStatus.sessionId, loadSessions]);

  const revokeOtherSessions = useCallback(async () => {
    setSessionsError('');
    try {
      const res = await revokeOtherOperatorSessions();
      await loadSessions();
      return { ok: true, revokedCount: res?.revokedCount || 0 };
    } catch (err) {
      const message = err?.message || 'Unable to revoke past sessions.';
      setSessionsError(message);
      return { ok: false, message };
    }
  }, [loadSessions]);

  const requiresUnlock = Boolean(ready && authStatus.securityEnabled && !authStatus.authenticated);
  const canAccessProtected = Boolean(ready && (!authStatus.securityEnabled || authStatus.authenticated));

  return {
    ready,
    authStatus,
    requiresUnlock,
    canAccessProtected,
    authError,
    sessionNotice,
    busy,
    sessions,
    sessionsError,
    refreshAuthStatus,
    login,
    setupAndUnlock,
    logout,
    loadSessions,
    revokeSession,
    revokeOtherSessions,
  };
}
