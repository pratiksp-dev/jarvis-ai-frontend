import React, { useState } from 'react';
import { GlassPanel } from '../common/GlassPanel.jsx';
import { StatusIndicator } from '../common/StatusIndicator.jsx';

function CategoryIcon({ category }) {
  if (category === 'Mobile Terminal') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="7" y="2" width="10" height="20" rx="2" />
        <line x1="12" y1="18" x2="12.01" y2="18" />
      </svg>
    );
  }
  if (category === 'Tablet Console') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <line x1="12" y1="18" x2="12.01" y2="18" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  );
}

export function ConnectedNodes({
  nodes,
  currentAlias,
  syncState,
  error,
  securityEnabled,
  currentSessionId,
  onSync,
  onRefresh,
  onRevokeSession,
  onRemoveNode,
  onClearStaleNodes,
}) {
  const [aliasInput, setAliasInput] = useState(currentAlias);
  const [revokeNote, setRevokeNote] = useState('');

  const handleRenameSync = (e) => {
    e.preventDefault();
    if (!aliasInput.trim()) return;
    onSync(aliasInput.trim());
  };

  const handleRevokeAttempt = async () => {
    if (!securityEnabled) {
      setRevokeNote('Session revocation is available only when operator security is enabled.');
      return;
    }
    if (!currentSessionId) {
      setRevokeNote('No active operator session ID found.');
      return;
    }
    const result = await onRevokeSession(currentSessionId);
    setRevokeNote(result.ok ? 'Session revoked.' : result.message);
  };

  return (
    <GlassPanel
      title="CONNECTED NODES"
      icon={(
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="5" r="3" />
          <circle cx="5" cy="19" r="3" />
          <circle cx="19" cy="19" r="3" />
          <line x1="12" y1="8" x2="5" y2="16" />
          <line x1="12" y1="8" x2="19" y2="16" />
        </svg>
      )}
      rightSlot={(
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className={`panel-sub-pill ${syncState === 'SYNCED' ? 'ok' : 'warn'}`}>
            {syncState}
          </span>
          {nodes.some((n) => !n.isCurrent) && typeof onClearStaleNodes === 'function' && (
            <button type="button" className="hud-link-btn" onClick={onClearStaleNodes}>
              Clear Old
            </button>
          )}
          <button type="button" className="hud-link-btn" onClick={onRefresh}>
            Refresh
          </button>
        </div>
      )}
    >
      <form onSubmit={handleRenameSync} style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        <input
          type="text"
          className="hud-text-input"
          style={{ flex: 1 }}
          maxLength={40}
          value={aliasInput}
          onChange={(e) => setAliasInput(e.target.value)}
          placeholder="Privacy-safe node alias"
          aria-label="Node alias"
        />
        <button type="submit" className="hud-action-btn">Sync Node</button>
      </form>

      {error && (
        <div className="state-box error" style={{ marginBottom: '10px' }}>
          {error}
        </div>
      )}

      {nodes.length === 0 ? (
        <div className="state-box">
          No synchronized device nodes detected yet. Connect to the backend and click Sync Node.
        </div>
      ) : (
        <ul className="nodes-list">
          {nodes.map((node) => (
            <li key={node.nodeKey} className={`node-card ${node.isCurrent ? 'current' : ''}`}>
              <div className="node-card-top">
                <div className="node-alias-group">
                  <CategoryIcon category={node.category} />
                  <span className="node-alias">{node.alias}</span>
                  {node.isCurrent && <span className="panel-sub-pill ok">Current</span>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <StatusIndicator
                    tone={node.connectionStatus === 'ONLINE' ? 'online' : node.connectionStatus === 'IDLE' ? 'warning' : 'offline'}
                    label={node.connectionStatus}
                  />
                  {!node.isCurrent && node.uid && typeof onRemoveNode === 'function' && (
                    <button
                      type="button"
                      className="hud-link-btn"
                      onClick={() => onRemoveNode(node.uid)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="node-meta-row">
                <span>{node.category} • {node.nodeKey}</span>
                <span>
                  {node.lastSeenAt
                    ? `Synced ${new Date(node.lastSeenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : 'Pending'}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
          Identifiers masked for privacy
        </span>
        <button type="button" className="hud-link-btn" onClick={handleRevokeAttempt}>
          Revoke Session
        </button>
      </div>
      {revokeNote && (
        <div style={{ marginTop: '6px', fontSize: '0.74rem', color: 'var(--warning-amber)' }}>
          {revokeNote}
        </div>
      )}
    </GlassPanel>
  );
}
