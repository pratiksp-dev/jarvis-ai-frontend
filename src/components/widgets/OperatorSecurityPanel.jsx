import React, { useEffect } from 'react';
import { GlassPanel } from '../common/GlassPanel.jsx';

export function OperatorSecurityPanel({ auth }) {
  const {
    authStatus,
    sessions,
    sessionsError,
    busy,
    loadSessions,
    revokeSession,
    revokeOtherSessions,
    logout,
  } = auth;

  const activeSessions = sessions.filter((s) => !s.revoked);

  useEffect(() => {
    if (authStatus.securityEnabled && authStatus.authenticated) {
      loadSessions();
    }
  }, [authStatus.authenticated, authStatus.securityEnabled, loadSessions]);

  if (!authStatus.securityEnabled) {
    return (
      <GlassPanel title="OPERATOR SECURITY & SESSIONS">
        <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
          Passcode authentication is currently disabled in backend configuration (local development mode).
        </p>
      </GlassPanel>
    );
  }

  return (
    <GlassPanel
      title="OPERATOR SECURITY & SESSIONS"
      rightSlot={(
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button type="button" className="hud-link-btn" onClick={loadSessions} disabled={busy}>
            Refresh
          </button>
          {activeSessions.length > 1 && typeof revokeOtherSessions === 'function' && (
            <button
              type="button"
              className="hud-link-btn"
              onClick={revokeOtherSessions}
              disabled={busy}
            >
              Revoke Others
            </button>
          )}
          <button
            type="button"
            className="hud-action-btn"
            onClick={logout}
            disabled={busy}
          >
            Lock Console
          </button>
        </div>
      )}
    >
      <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
        Authenticated as <strong>{authStatus.deviceName || 'Operator Console'}</strong>
        {authStatus.expiresAt
          ? ` • Expires ${new Date(authStatus.expiresAt).toLocaleString()}`
          : ''}
      </p>

      {sessionsError && (
        <div className="state-box error">{sessionsError}</div>
      )}

      {activeSessions.length === 0 ? (
        <div className="state-box">No active operator sessions found.</div>
      ) : (
        <ul className="nodes-list">
          {activeSessions.map((session) => (
            <li key={session.sessionId} className={`node-card ${session.current ? 'current' : ''}`}>
              <div className="node-card-top">
                <div className="node-alias-group">
                  <span className="node-alias">{session.deviceName || 'Operator Session'}</span>
                  {session.current && <span className="panel-sub-pill ok">Current</span>}
                  {session.revoked && <span className="panel-sub-pill warn">Revoked</span>}
                </div>
                {!session.revoked && (
                  <button
                    type="button"
                    className="hud-link-btn"
                    onClick={() => revokeSession(session.sessionId)}
                    disabled={busy}
                  >
                    Revoke
                  </button>
                )}
              </div>
              <div className="node-meta-row">
                <span>{session.deviceType || 'WEB'}</span>
                <span>
                  {session.lastUsedAt
                    ? `Active ${new Date(session.lastUsedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : 'Created'}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </GlassPanel>
  );
}
