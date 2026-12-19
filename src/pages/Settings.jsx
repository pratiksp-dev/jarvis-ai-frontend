import React from 'react';
import { ConnectedNodes } from '../components/widgets/ConnectedNodes.jsx';
import { DesktopCompanionPanel } from '../components/widgets/DesktopCompanionPanel.jsx';
import { MemoryManager } from '../components/widgets/MemoryManager.jsx';
import { OperatorSecurityPanel } from '../components/widgets/OperatorSecurityPanel.jsx';

const LOCATION_LABELS = {
  READY: 'System Location Active',
  DETECTING: 'Detecting System Location...',
  DENIED: 'Permission Needed (Browser Location)',
  TIMEOUT: 'Location Timed Out (Retry or Name City)',
  UNAVAILABLE: 'OS Location Unavailable (Check Windows Location)',
  UNSUPPORTED: 'Geolocation Unsupported',
};

export function Settings({
  voiceMode,
  onChangeVoiceMode,
  autoSpeak,
  onToggleAutoSpeak,
  standbyTimeoutSec,
  onChangeStandbyTimeout,
  settingsSyncError,
  deviceStatus,
  deviceLocation,
  securityEnabled,
  auth,
  agentStatus,
  backendOnline,
  onClose,
}) {
  const effectiveSecurity = auth?.authStatus?.securityEnabled ?? securityEnabled;
  const currentSessionId = auth?.authStatus?.sessionId || null;

  return (
    <div className="settings-backdrop" role="dialog" aria-modal="true" aria-label="Tejas Settings">
      <div className="settings-modal">
        <div className="panel-head">
          <span className="panel-head-title">J.A.R.V.I.S. System Settings</span>
          <button type="button" className="hud-link-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="node-card">
          <div className="node-card-top">
            <strong style={{ fontSize: '0.86rem' }}>Automatic System Location & Time</strong>
            <button type="button" className="hud-link-btn" onClick={deviceLocation.requestLocation}>
              Refresh
            </button>
          </div>
          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Status: <strong>{LOCATION_LABELS[deviceLocation.locationStatus] || 'Active'}</strong> &bull; Timezone:{' '}
            <strong>{deviceLocation.timeZone}</strong>
          </p>
        </div>

        <div className="node-card">
          <strong style={{ fontSize: '0.86rem' }}>Voice Interaction Protocol (Synced)</strong>
          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Listens automatically for the wake word <strong>&ldquo;Jarvis&rdquo;</strong> when active. Say{' '}
            <strong>&ldquo;Jarvis terminate&rdquo;</strong> to end.
          </p>
          <div style={{ display: 'flex', gap: '8px', marginTop: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="hud-action-btn"
              style={{
                borderColor: voiceMode === 'CLICK_TO_TALK' ? 'var(--neon-cyan)' : 'var(--border-thin)',
                opacity: voiceMode === 'CLICK_TO_TALK' ? 1 : 0.65,
              }}
              onClick={() => onChangeVoiceMode('CLICK_TO_TALK')}
            >
              Click-to-Talk
            </button>
            <button
              type="button"
              className="hud-action-btn"
              style={{
                borderColor: voiceMode === 'CONTINUOUS' ? 'var(--neon-cyan)' : 'var(--border-thin)',
                opacity: voiceMode === 'CONTINUOUS' ? 1 : 0.65,
              }}
              onClick={() => onChangeVoiceMode('CONTINUOUS')}
            >
              Continuous Session
            </button>
            <button
              type="button"
              className="hud-action-btn"
              onClick={() => onToggleAutoSpeak(!autoSpeak)}
            >
              {autoSpeak ? 'Vocal Output: Enabled' : 'Vocal Output: Muted'}
            </button>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              Standby:
              <select
                className="hud-select-input"
                aria-label="Standby timeout seconds"
                value={standbyTimeoutSec || 25}
                onChange={(e) => onChangeStandbyTimeout?.(Number(e.target.value))}
              >
                <option value={10}>10s</option>
                <option value={15}>15s</option>
                <option value={25}>25s</option>
                <option value={45}>45s</option>
              </select>
            </label>
          </div>
          {settingsSyncError && (
            <div className="state-box error" style={{ marginTop: '8px' }}>
              {settingsSyncError}
            </div>
          )}
        </div>

        {agentStatus && (
          <DesktopCompanionPanel
            backendOnline={backendOnline}
            canAccessProtected={auth ? auth.canAccessProtected : true}
            agentStatus={agentStatus}
          />
        )}

        {effectiveSecurity && auth && <OperatorSecurityPanel auth={auth} />}

        <MemoryManager />

        <ConnectedNodes
          nodes={deviceStatus.nodes}
          currentAlias={deviceStatus.currentAlias}
          syncState={deviceStatus.syncState}
          error={deviceStatus.error}
          securityEnabled={effectiveSecurity}
          currentSessionId={currentSessionId}
          onSync={deviceStatus.syncNode}
          onRefresh={deviceStatus.refreshNodes}
          onRevokeSession={auth?.revokeSession || deviceStatus.revokeSession}
          onRemoveNode={deviceStatus.removeNode}
          onClearStaleNodes={deviceStatus.clearStaleNodes}
        />
      </div>
    </div>
  );
}
