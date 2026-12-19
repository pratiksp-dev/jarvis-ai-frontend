import React, { useCallback, useEffect, useState } from 'react';
import {
  createAgentPairing,
  fetchAgentPairings,
  revokeAgentPairing,
} from '../../services/authService.js';
import { GlassPanel } from '../common/GlassPanel.jsx';
import { StatusIndicator } from '../common/StatusIndicator.jsx';

const CAPABILITY_OPTIONS = [
  { value: '', label: 'All capabilities' },
  { value: 'browser_media_control', label: 'browser_media_control (YouTube / Media)' },
  { value: 'browser_search_site', label: 'browser_search_site (Website Search)' },
  { value: 'discover_apps', label: 'discover_apps (App Discovery)' },
  { value: 'launch_app', label: 'launch_app (App Launcher)' },
  { value: 'list_files', label: 'list_files (File Browser)' },
  { value: 'get_system_resources', label: 'get_system_resources (Telemetry)' },
  { value: 'read_screen', label: 'read_screen (Explicit Screen Read)' },
];

export function DesktopCompanionPanel({
  backendOnline,
  canAccessProtected,
  agentStatus,
}) {
  const {
    companion,
    selectedCapability,
    setSelectedCapability,
    loading,
    error,
    refreshAgentStatus,
  } = agentStatus;

  const [pairings, setPairings] = useState([]);
  const [pairingLabel, setPairingLabel] = useState('Windows Workstation');
  const [createdSecret, setCreatedSecret] = useState(null);
  const [pairingError, setPairingError] = useState('');
  const [pairingBusy, setPairingBusy] = useState(false);

  const loadPairings = useCallback(async () => {
    if (!backendOnline || !canAccessProtected) {
      setPairings([]);
      return;
    }
    try {
      const list = await fetchAgentPairings();
      setPairings(list);
      setPairingError('');
    } catch (err) {
      setPairingError(err?.message || 'Unable to load desktop pairings.');
    }
  }, [backendOnline, canAccessProtected]);

  useEffect(() => {
    loadPairings();
  }, [loadPairings]);

  const handleCapabilityChange = (e) => {
    const cap = e.target.value;
    setSelectedCapability(cap);
    refreshAgentStatus(cap);
  };

  const handleCreatePairing = async (e) => {
    e.preventDefault();
    setPairingBusy(true);
    setPairingError('');
    try {
      const res = await createAgentPairing({
        deviceLabel: pairingLabel.trim() || 'Windows Workstation',
      });
      // Store newly issued secret only in ephemeral React state; never write to localStorage or logs.
      setCreatedSecret(res);
      await loadPairings();
      await refreshAgentStatus();
    } catch (err) {
      setPairingError(err?.message || 'Unable to create desktop pairing.');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleRevokePairing = async (pairingId) => {
    setPairingBusy(true);
    setPairingError('');
    try {
      await revokeAgentPairing(pairingId);
      await loadPairings();
      await refreshAgentStatus();
    } catch (err) {
      setPairingError(err?.message || 'Unable to revoke pairing.');
    } finally {
      setPairingBusy(false);
    }
  };

  return (
    <GlassPanel
      title="WINDOWS DESKTOP COMPANION"
      rightSlot={(
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <StatusIndicator tone={companion.tone} label={companion.label} />
          <button
            type="button"
            className="hud-link-btn"
            onClick={() => {
              refreshAgentStatus();
              loadPairings();
            }}
            disabled={loading || !backendOnline}
          >
            {loading ? 'Checking...' : 'Refresh'}
          </button>
        </div>
      )}
    >
      <div className="companion-summary-grid">
        <div className="companion-metric">
          <span className="companion-metric-label">Backend API</span>
          <span className="companion-metric-value">
            {backendOnline ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="companion-metric">
          <span className="companion-metric-label">Companion State</span>
          <span className="companion-metric-value">{companion.label}</span>
        </div>
        <div className="companion-metric">
          <span className="companion-metric-label">Transport Mode</span>
          <span className="companion-metric-value">{companion.agentMode}</span>
        </div>
        <div className="companion-metric">
          <span className="companion-metric-label">Paired Device</span>
          <span className="companion-metric-value">{companion.deviceAlias || 'None'}</span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          Capability Probe:
          <select
            className="hud-select-input"
            aria-label="Check companion capability"
            value={selectedCapability}
            onChange={handleCapabilityChange}
            disabled={!backendOnline}
          >
            {CAPABILITY_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
          Registered tools: <strong>{companion.registeredCapabilities.length}</strong>
        </span>
      </div>

      <div className={`state-box ${companion.tone === 'online' ? 'ok' : companion.tone === 'offline' ? 'error' : ''}`}>
        <strong>{companion.code}:</strong> {companion.recoveryGuidance}
      </div>

      {error && (
        <div className="state-box error">{error}</div>
      )}

      {backendOnline && canAccessProtected && (
        <div className="companion-pairings-section">
          <form onSubmit={handleCreatePairing} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="hud-text-input"
              style={{ flex: 1, minWidth: '160px' }}
              value={pairingLabel}
              onChange={(e) => setPairingLabel(e.target.value)}
              placeholder="Windows PC label"
              aria-label="Desktop pairing label"
              maxLength={60}
            />
            <button type="submit" className="hud-action-btn" disabled={pairingBusy}>
              {pairingBusy ? 'Creating...' : 'Create Pairing'}
            </button>
          </form>

          {createdSecret && (
            <div className="state-box" style={{ marginTop: '8px' }} role="status">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <strong>One-Time Pairing Credential (save in Windows DPAPI now):</strong>
                <button
                  type="button"
                  className="hud-link-btn"
                  onClick={() => setCreatedSecret(null)}
                >
                  Dismiss
                </button>
              </div>
              <div style={{ marginTop: '4px', fontSize: '0.74rem', wordBreak: 'break-all' }}>
                Pairing ID: <code>{createdSecret.pairingId}</code>
                <br />
                Device UID: <code>{createdSecret.deviceUid}</code>
                <br />
                One-Time Secret: <code>{createdSecret.pairingSecret}</code>
              </div>
            </div>
          )}

          {pairingError && (
            <div className="state-box error" style={{ marginTop: '8px' }}>{pairingError}</div>
          )}

          {pairings.filter((item) => item.status !== 'REVOKED').length > 0 && (
            <ul className="nodes-list" style={{ marginTop: '8px' }}>
              {pairings
                .filter((item) => item.status !== 'REVOKED')
                .map((item) => (
                <li key={item.pairingId} className="node-card">
                  <div className="node-card-top">
                    <span className="node-alias">{item.deviceLabel || item.deviceUid}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className={`panel-sub-pill ${item.status === 'ONLINE' ? 'ok' : 'warn'}`}>
                        {item.status}
                      </span>
                      {item.status !== 'REVOKED' && (
                        <button
                          type="button"
                          className="hud-link-btn"
                          onClick={() => handleRevokePairing(item.pairingId)}
                          disabled={pairingBusy}
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="node-meta-row">
                    <span>Pairing: {item.pairingId}</span>
                    <span>Capabilities: {item.capabilities?.length || 0}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </GlassPanel>
  );
}
